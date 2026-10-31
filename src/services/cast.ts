import { getConfig, type EngineId, type Quality } from "../config.js";
import { enqueue } from "../jobs.js";
import type { CharacterInput, LocationInput } from "../schemas.js";
import { addLog, slugify, updateStory } from "../store.js";

/** Cast e luoghi: creazione, model sheet in coda, approvazione. */

export interface CastIds {
  characters: Record<string, string>;
  locations: Record<string, string>;
}

/** Crea o aggiorna personaggi e luoghi; un elemento esistente si riconosce dall'id o dal nome. */
export async function upsertCast(
  storyId: string,
  { characters = [], locations = [], actor = "director" }: { characters?: CharacterInput[]; locations?: LocationInput[]; actor?: string },
): Promise<CastIds> {
  const ids: CastIds = { characters: {}, locations: {} };
  await updateStory(storyId, (s) => {
    for (const c of characters) {
      const existing = s.characters.find((x) => (c.id ? x.id === c.id : x.name.toLowerCase() === c.name.toLowerCase()));
      if (existing) {
        const changedLook = (c.visual && c.visual !== existing.visual) || (c.outfit && c.outfit !== existing.outfit);
        Object.assign(existing, Object.fromEntries(Object.entries(c).filter(([k, v]) => v !== undefined && k !== "id")));
        if (changedLook && existing.sheet.approvedId) {
          addLog(s, "character-designer", `Aspetto di ${existing.name} cambiato: il model sheet approvato potrebbe non corrispondere più`);
        }
        ids.characters[existing.name] = existing.id;
      } else {
        let id = slugify(c.name);
        while (s.characters.some((x) => x.id === id)) id += "-2";
        s.characters.push({
          id,
          name: c.name,
          role: c.role ?? "main",
          visual: c.visual ?? "",
          outfit: c.outfit ?? "",
          personality: c.personality ?? "",
          voice: c.voice ?? "",
          sheet: { status: "none", candidates: [] },
        });
        ids.characters[c.name] = id;
      }
    }
    for (const l of locations) {
      const existing = s.locations.find((x) => (l.id ? x.id === l.id : x.name.toLowerCase() === l.name.toLowerCase()));
      if (existing) {
        if (l.visual) existing.visual = l.visual;
        existing.name = l.name;
        ids.locations[existing.name] = existing.id;
      } else {
        let id = slugify(l.name);
        while (s.locations.some((x) => x.id === id)) id += "-2";
        s.locations.push({ id, name: l.name, visual: l.visual ?? "", image: { status: "none", candidates: [] } });
        ids.locations[l.name] = id;
      }
    }
    if (s.phase === "scripting" && s.characters.length) s.phase = "design";
    addLog(s, actor, `Cast aggiornato: ${characters.length} personaggi, ${locations.length} luoghi`);
  });
  return ids;
}

export interface DesignOptions {
  characterIds?: string[];
  locationIds?: string[];
  variants?: number;
  engine?: EngineId;
  quality?: Quality;
  model?: string;
}

/**
 * Mette in coda model sheet e luoghi. Senza id: tutto ciò che non ha ancora
 * proposte (comparse escluse). I job partono solo dopo il salvataggio della storia.
 */
export async function generateDesign(storyId: string, opts: DesignOptions = {}) {
  const cfg = getConfig();
  const engine = opts.engine ?? cfg.engine;
  const quality = opts.quality ?? cfg.defaultQuality;
  const variants = opts.variants ?? 2;
  const queued: string[] = [];
  const jobs: { kind: "character" | "location"; targetId: string; n: number }[] = [];
  await updateStory(storyId, (s) => {
    if (!s.style) throw new Error("Prima definisci lo stile grafico con story_update(style)");
    const chars = opts.characterIds
      ? s.characters.filter((c) => opts.characterIds!.includes(c.id))
      : s.characters.filter((c) => c.role !== "extra" && c.sheet.candidates.length === 0);
    const locs = opts.locationIds
      ? s.locations.filter((l) => opts.locationIds!.includes(l.id))
      : s.locations.filter((l) => l.image.candidates.length === 0);
    const missingVisual = chars.find((c) => !c.visual);
    if (missingVisual) throw new Error(`Il personaggio ${missingVisual.name} non ha una descrizione visiva`);
    for (const c of chars) {
      c.sheet.status = "queued";
      c.sheet.queuedWith = { engine, quality, model: opts.model, n: variants };
      jobs.push({ kind: "character", targetId: c.id, n: variants });
      queued.push(`personaggio ${c.name}`);
    }
    for (const l of locs) {
      l.image.status = "queued";
      l.image.queuedWith = { engine, quality, model: opts.model, n: 1 };
      jobs.push({ kind: "location", targetId: l.id, n: 1 });
      queued.push(`luogo ${l.name}`);
    }
    if (queued.length) {
      s.phase = "design";
      addLog(s, "character-designer", `In coda: ${queued.join(", ")}`);
    }
  });
  for (const j of jobs) enqueue({ storyId, ...j, engine, quality, model: opts.model });
  return { queued, engine, quality };
}

/** Approva una proposta: diventa il riferimento passato a ogni vignetta in cui compare. */
export async function approveDesign(storyId: string, kind: "character" | "location", id: string, imageId: string) {
  let name = "";
  let remaining = 0;
  await updateStory(storyId, (s) => {
    const asset = kind === "character" ? s.characters.find((c) => c.id === id) : s.locations.find((l) => l.id === id);
    if (!asset) throw new Error(`${kind} ${id} non trovato`);
    const va = "sheet" in asset ? asset.sheet : asset.image;
    if (!va.candidates.some((c) => c.id === imageId)) throw new Error(`Immagine ${imageId} non tra le proposte di ${asset.name}`);
    va.approvedId = imageId;
    va.status = "approved";
    name = asset.name;
    remaining =
      s.characters.filter((c) => c.role !== "extra" && !c.sheet.approvedId).length +
      s.locations.filter((l) => !l.image.approvedId).length;
    addLog(s, "user", `Approvato ${kind === "character" ? "il personaggio" : "il luogo"} ${asset.name}`);
  });
  return { name, remaining };
}
