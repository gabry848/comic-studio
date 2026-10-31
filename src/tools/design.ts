import { z } from "zod";
import { getConfig, type EngineId, type Quality } from "../config.js";
import { enqueue } from "../jobs.js";
import { CharacterRole } from "../schemas.js";
import { server } from "../studio.js";
import { addLog, slugify, updateStory } from "../store.js";
import { fail, ok, safe } from "./util.js";

const EngineEnum = z.enum(["openai", "comfyui", "drawthings", "mock"]);
const QualityEnum = z.enum(["low", "medium", "high", "xhigh", "max"]);

const CharacterInput = z.object({
  id: z.string().optional().describe("Ometti per crearne uno nuovo; passa l'id per modificarlo"),
  name: z.string(),
  role: CharacterRole.optional(),
  visual: z.string().optional().describe("Descrizione visiva canonica, molto precisa (in inglese o italiano)"),
  outfit: z.string().optional(),
  personality: z.string().optional(),
  voice: z.string().optional(),
});

const LocationInput = z.object({
  id: z.string().optional(),
  name: z.string(),
  visual: z.string().optional(),
});

export const castUpsert = server.tool(
  {
    name: "cast_upsert",
    title: "Crea/modifica cast e luoghi",
    description:
      "Crea o aggiorna personaggi e luoghi ricorrenti della Bibbia. Le comparse (role 'extra') non ricevono model sheet. Restituisce gli id da usare nella sceneggiatura.",
    inputSchema: z.object({
      storyId: z.string(),
      characters: z.array(CharacterInput).default([]),
      locations: z.array(LocationInput).default([]),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  safe(async ({ storyId, characters, locations }) => {
    const ids: { characters: Record<string, string>; locations: Record<string, string> } = { characters: {}, locations: {} };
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
      addLog(s, "director", `Cast aggiornato: ${characters.length} personaggi, ${locations.length} luoghi`);
    });
    return ok(`Cast aggiornato.\n${JSON.stringify(ids, null, 1)}`);
  }),
);

export const designGenerate = server.tool(
  {
    name: "design_generate",
    title: "Genera model sheet e luoghi",
    description:
      "Mette in coda la generazione delle model sheet dei personaggi (più varianti tra cui scegliere) e delle tavole dei luoghi. Risponde subito: controlla con show_cast o story_get(cast). Se non indichi id, genera tutto ciò che non ha ancora immagini (comparse escluse).",
    inputSchema: z.object({
      storyId: z.string(),
      characterIds: z.array(z.string()).optional(),
      locationIds: z.array(z.string()).optional(),
      variants: z.number().int().min(1).max(4).default(2).describe("Proposte per personaggio"),
      engine: EngineEnum.optional().describe("Motore: default da configurazione"),
      quality: QualityEnum.optional(),
      model: z.string().optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
  safe(async ({ storyId, characterIds, locationIds, variants, engine, quality, model }) => {
    const cfg = getConfig();
    const eng = (engine ?? cfg.engine) as EngineId;
    const q = (quality ?? cfg.defaultQuality) as Quality;
    const queued: string[] = [];
    await updateStory(storyId, (s) => {
      if (!s.style) throw new Error("Prima definisci lo stile grafico con story_update(style)");
      const chars = characterIds
        ? s.characters.filter((c) => characterIds.includes(c.id))
        : s.characters.filter((c) => c.role !== "extra" && c.sheet.candidates.length === 0);
      const locs = locationIds
        ? s.locations.filter((l) => locationIds.includes(l.id))
        : s.locations.filter((l) => l.image.candidates.length === 0);
      for (const c of chars) {
        if (!c.visual) throw new Error(`Il personaggio ${c.name} non ha una descrizione visiva`);
        c.sheet.status = "queued";
        enqueue({ storyId, kind: "character", targetId: c.id, engine: eng, quality: q, n: variants, model });
        queued.push(`personaggio ${c.name}`);
      }
      for (const l of locs) {
        l.image.status = "queued";
        enqueue({ storyId, kind: "location", targetId: l.id, engine: eng, quality: q, n: 1, model });
        queued.push(`luogo ${l.name}`);
      }
      if (queued.length) {
        s.phase = "design";
        addLog(s, "character-designer", `In coda: ${queued.join(", ")}`);
      }
    });
    if (!queued.length) return ok("Niente da generare: tutti hanno già proposte. Passa characterIds/locationIds per rigenerare.");
    return ok(`In coda (${eng}, qualità ${q}): ${queued.join(", ")}. Mostra show_cast per seguire l'avanzamento.`);
  }),
);

export const designApprove = server.tool(
  {
    name: "design_approve",
    title: "Approva model sheet o luogo",
    description:
      "Approva l'immagine scelta per un personaggio o un luogo: diventa il riferimento passato a ogni vignetta in cui compare.",
    inputSchema: z.object({
      storyId: z.string(),
      kind: z.enum(["character", "location"]),
      id: z.string(),
      imageId: z.string().describe("id della proposta (candidates)"),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  safe(async ({ storyId, kind, id, imageId }) => {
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
    if (!name) return fail("Niente approvato");
    return ok(`Approvato ${name}. Da approvare ancora: ${remaining}.`);
  }),
);
