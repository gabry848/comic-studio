import { getConfig, type EngineId, type Quality } from "../config.js";
import { saveImageVersion } from "../images.js";
import { enqueue, syncWardrobe } from "../jobs.js";
import { outfitImageFor, usableImage } from "../prompts.js";
import type { CharacterInput, ImageVersion, LocationInput, LocationViewInput, OutfitInput, Story } from "../schemas.js";
import { addLog, loadStory, slugify, updateStory } from "../store.js";
import { storiesUsingBibleItem } from "./bible.js";
import { outfitVisibleFor } from "../wardrobe.js";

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
          description: c.description ?? "",
          visual: c.visual ?? "",
          outfit: c.outfit ?? "",
          personality: c.personality ?? "",
          voice: c.voice ?? "",
          sheet: { status: "none", candidates: [] },
          uploads: [],
          outfits: [],
          mainOutfits: {},
        });
        ids.characters[c.name] = id;
      }
    }
    for (const l of locations) {
      const existing = s.locations.find((x) => (l.id ? x.id === l.id : x.name.toLowerCase() === l.name.toLowerCase()));
      if (existing) {
        if (l.visual) existing.visual = l.visual;
        if (l.description !== undefined) existing.description = l.description;
        existing.name = l.name;
        ids.locations[existing.name] = existing.id;
      } else {
        let id = slugify(l.name);
        while (s.locations.some((x) => x.id === id)) id += "-2";
        s.locations.push({ id, name: l.name, description: l.description ?? "", visual: l.visual ?? "", image: { status: "none", candidates: [] }, uploads: [], views: [] });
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
  /** approva subito la prima immagine generata (modifiche fatte dalla chat) */
  autoApprove?: boolean;
  /** parte dalla model sheet attuale: stessa persona, cambia solo ciò che dicono le note (es. il vestito) */
  keepIdentity?: boolean;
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
      c.sheet.queuedWith = { engine, quality, model: opts.model, n: variants, autoApprove: opts.autoApprove, keepIdentity: opts.keepIdentity };
      jobs.push({ kind: "character", targetId: c.id, n: variants });
      queued.push(`personaggio ${c.name}`);
    }
    for (const l of locs) {
      l.image.status = "queued";
      l.image.queuedWith = { engine, quality, model: opts.model, n: 1, autoApprove: opts.autoApprove };
      jobs.push({ kind: "location", targetId: l.id, n: 1 });
      queued.push(`luogo ${l.name}`);
    }
    if (queued.length) {
      s.phase = "design";
      addLog(s, "character-designer", `In coda: ${queued.join(", ")}`);
    }
  });
  for (const j of jobs)
    enqueue({
      storyId,
      ...j,
      engine,
      quality,
      model: opts.model,
      autoApprove: opts.autoApprove,
      keepIdentity: j.kind === "character" ? opts.keepIdentity : undefined,
    });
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
  if (kind === "character") await syncWardrobe(storyId, id);
  return { name, remaining };
}

type CastKind = "character" | "location";

function castMember(s: Story, kind: CastKind, id: string) {
  const m = kind === "character" ? s.characters.find((c) => c.id === id) : s.locations.find((l) => l.id === id);
  if (!m) throw new Error(`${kind === "character" ? "Personaggio" : "Luogo"} ${id} non trovato`);
  return { member: m, asset: "sheet" in m ? m.sheet : m.image };
}

/** Salva un'immagine fornita dall'autore: diventa un riferimento per le prossime model sheet. */
export async function addUpload(storyId: string, kind: CastKind, id: string, data: Buffer, label = "author upload"): Promise<ImageVersion> {
  castMember(await loadStory(storyId), kind, id);
  const dir = `${kind === "character" ? "characters" : "locations"}/${id}/uploads`;
  const version = await saveImageVersion(storyId, dir, data, { engine: "upload", model: "", quality: "", costUsd: 0, prompt: label, refs: [] });
  await updateStory(storyId, (s) => {
    const { member } = castMember(s, kind, id);
    member.uploads.push(version);
    addLog(s, "user", `Immagine caricata per ${member.name}`);
  });
  return version;
}

/** Toglie un'immagine dai riferimenti (il file resta su disco). */
export async function removeUpload(storyId: string, kind: CastKind, id: string, uploadId: string): Promise<void> {
  await updateStory(storyId, (s) => {
    const { member } = castMember(s, kind, id);
    member.uploads = member.uploads.filter((u) => u.id !== uploadId);
  });
}

/** Usa direttamente un'immagine caricata come model sheet (o immagine del luogo) approvata. */
export async function useUploadAsSheet(storyId: string, kind: CastKind, id: string, uploadId: string): Promise<void> {
  await updateStory(storyId, (s) => {
    const { member, asset } = castMember(s, kind, id);
    const up = member.uploads.find((u) => u.id === uploadId);
    if (!up) throw new Error(`Immagine ${uploadId} non trovata tra quelle caricate per ${member.name}`);
    if (!asset.candidates.some((c) => c.id === up.id)) asset.candidates.push(up);
    asset.approvedId = up.id;
    asset.status = "approved";
    addLog(s, "user", `Immagine caricata approvata come riferimento di ${member.name}`);
  });
  if (kind === "character") await syncWardrobe(storyId, id);
}

/** Toglie un personaggio o un luogo dalla storia (le immagini restano su disco). */
/**
 * Toglie un personaggio o un luogo, ma solo se nessuno lo usa: nella Bibbia
 * del progetto se non è in nessuna storia, in una storia se non è nelle
 * vignette (o, per i luoghi, nelle scene).
 */
export async function removeCastMember(storyId: string, kind: CastKind, id: string): Promise<void> {
  const before = await loadStory(storyId);
  const { member } = castMember(before, kind, id);
  if (before.kind === "bible") {
    const users = await storiesUsingBibleItem(storyId, kind, id);
    if (users.length) throw new Error(`${member.name} è usato in ${users.map((s) => `«${s.title}»`).join(", ")}: toglilo prima da lì`);
  }
  await updateStory(storyId, (s) => {
    const { member } = castMember(s, kind, id);
    const used =
      kind === "character"
        ? s.panels.some((p) => p.characters.some((c) => c.characterId === id))
        : s.panels.some((p) => p.locationId === id) || s.scenes.some((sc) => sc.locationId === id);
    if (used) throw new Error(`${member.name} è già usato in questa storia: non si può togliere`);
    if (kind === "character") s.characters = s.characters.filter((c) => c.id !== id);
    else s.locations = s.locations.filter((l) => l.id !== id);
    addLog(s, "user", `Rimosso ${member.name}`);
  });
}

/** Mette in coda prove dello stile grafico: una scena d'esempio (subject) disegnata nello stile della storia; approve = la prima diventa l'immagine dello stile. */
export async function generateStyleSamples(
  storyId: string,
  { subject = "", n = 1, engine, quality, approve }: { subject?: string; n?: number; engine?: EngineId; quality?: Quality; approve?: boolean } = {},
) {
  const cfg = getConfig();
  const eng = engine ?? cfg.engine;
  const q = quality ?? cfg.thumbQuality;
  await updateStory(storyId, (s) => {
    if (!s.style) throw new Error("Prima definisci lo stile grafico");
    s.styleSamples.status = "queued";
    s.styleSamples.queuedWith = { engine: eng, quality: q, n, autoApprove: approve };
    addLog(s, "director", `Prove di stile in coda: ${n}`);
  });
  enqueue({ storyId, kind: "style", targetId: subject, engine: eng, quality: q, n, autoApprove: approve });
  return { engine: eng, quality: q, n };
}

/** Approva una prova di stile come riferimento visivo dello stile. */
export async function approveStyleSample(storyId: string, imageId: string): Promise<void> {
  await updateStory(storyId, (s) => {
    if (!s.styleSamples.candidates.some((c) => c.id === imageId)) throw new Error(`Prova di stile ${imageId} non trovata`);
    s.styleSamples.approvedId = imageId;
    s.styleSamples.status = "approved";
  });
}

// --- guardaroba

function character(s: Story, id: string) {
  const c = s.characters.find((x) => x.id === id);
  if (!c) throw new Error(`Personaggio ${id} non trovato`);
  return c;
}

/** Crea o modifica un vestito del guardaroba (riconosciuto per id o nome). Restituisce l'id. */
export async function upsertOutfit(storyId: string, characterId: string, input: OutfitInput): Promise<string> {
  const { result } = await updateStory(storyId, (s) => {
    const c = character(s, characterId);
    const existing = c.outfits.find((o) => (input.id ? o.id === input.id : o.name.toLowerCase() === input.name.toLowerCase()));
    if (existing) {
      if (input.id) existing.name = input.name;
      if (input.description !== undefined) existing.description = input.description;
      if (input.visual !== undefined) existing.visual = input.visual;
      if (input.scope && !existing.baseOf) {
        existing.scope = input.scope;
        const current = usableImage(c.sheet)?.id;
        existing.sheetIds = input.scope === "all" ? [] : existing.sheetIds.length ? existing.sheetIds : current ? [current] : [];
      }
      addLog(s, "director", `Vestito «${existing.name}» di ${c.name} aggiornato`);
      return existing.id;
    }
    let id = slugify(input.name);
    while (c.outfits.some((o) => o.id === id)) id += "-2";
    const scope = input.scope ?? "all";
    c.outfits.push({
      id,
      name: input.name,
      description: input.description ?? "",
      visual: input.visual ?? "",
      image: { status: "none", candidates: [] },
      scope,
      sheetIds: scope === "version" ? [usableImage(c.sheet)?.id].filter((x): x is string => Boolean(x)) : [],
    });
    addLog(s, "director", `Nuovo vestito per ${c.name}: «${input.name}»`);
    return id;
  });
  return result;
}

/** Toglie un vestito dal guardaroba (le immagini restano su disco). */
export async function removeOutfit(storyId: string, characterId: string, outfitId: string): Promise<void> {
  await updateStory(storyId, (s) => {
    const c = character(s, characterId);
    c.outfits = c.outfits.filter((o) => o.id !== outfitId);
    for (const [sheetId, id] of Object.entries(c.mainOutfits)) if (id === outfitId) delete c.mainOutfits[sheetId];
    for (const p of s.panels) for (const pc of p.characters) if (pc.characterId === characterId && pc.outfitId === outfitId) pc.outfitId = undefined;
  });
}

/**
 * Disegna i vestiti sulla versione attuale del personaggio, mantenendo viso e
 * fisico. Senza id: quelli di questa versione che non hanno ancora un'immagine.
 */
export async function generateOutfitImages(storyId: string, characterId: string, opts: { outfitIds?: string[]; engine?: EngineId; quality?: Quality } = {}) {
  const cfg = getConfig();
  const engine = opts.engine ?? cfg.engine;
  const quality = opts.quality ?? cfg.defaultQuality;
  const targets: { id: string; name: string }[] = [];
  await updateStory(storyId, (s) => {
    if (!s.style) throw new Error("Prima definisci lo stile grafico");
    const c = character(s, characterId);
    const sheetId = usableImage(c.sheet)?.id;
    const list = opts.outfitIds
      ? c.outfits.filter((o) => opts.outfitIds!.includes(o.id))
      : c.outfits.filter((o) => outfitVisibleFor(o, sheetId) && !outfitImageFor(o, sheetId));
    for (const o of list) {
      o.image.status = "queued";
      o.image.queuedWith = { engine, quality, n: 1 };
      targets.push({ id: o.id, name: o.name });
    }
    if (targets.length) addLog(s, "character-designer", `Vestiti di ${c.name} in coda: ${targets.map((t) => t.name).join(", ")}`);
  });
  for (const t of targets) enqueue({ storyId, kind: "outfit", targetId: `${characterId}/${t.id}`, engine, quality, n: 1 });
  return { queued: targets.map((t) => t.name), engine, quality };
}

/**
 * Rende un vestito il principale della versione attuale del personaggio. Non
 * ridisegna il personaggio e non crea versioni: nelle vignette senza vestito
 * indicato indosserà questo. Se il vestito non ha ancora un'immagine per questa
 * versione, la disegna.
 */
export async function setDefaultOutfit(storyId: string, characterId: string, outfitId: string, opts: { engine?: EngineId; quality?: Quality } = {}) {
  let name = "";
  let draw = false;
  await updateStory(storyId, (s) => {
    const c = character(s, characterId);
    const o = c.outfits.find((x) => x.id === outfitId);
    if (!o) throw new Error(`Vestito ${outfitId} non trovato`);
    const sheetId = usableImage(c.sheet)?.id;
    if (!sheetId) throw new Error(`${c.name} non ha ancora una model sheet`);
    if (o.baseOf && o.baseOf !== sheetId) throw new Error(`«${o.name}» è il vestito di base di un'altra versione di ${c.name}`);
    if (o.baseOf) delete c.mainOutfits[sheetId];
    else c.mainOutfits[sheetId] = o.id;
    if (o.scope === "version" && !o.sheetIds.includes(sheetId)) o.sheetIds.push(sheetId);
    draw = !outfitImageFor(o, sheetId) && o.image.status !== "queued" && o.image.status !== "generating";
    name = o.name;
    addLog(s, "user", `Vestito principale di ${c.name}: «${o.name}»`);
  });
  if (draw) await generateOutfitImages(storyId, characterId, { outfitIds: [outfitId], engine: opts.engine, quality: opts.quality });
  return { name, drawing: draw };
}

// --- viste dei luoghi

function location(s: Story, id: string) {
  const l = s.locations.find((x) => x.id === id);
  if (!l) throw new Error(`Luogo ${id} non trovato`);
  return l;
}

function locationView(s: Story, locationId: string, viewId: string) {
  const l = location(s, locationId);
  const v = l.views.find((x) => x.id === viewId);
  if (!v) throw new Error(`Vista ${viewId} non trovata in ${l.name}`);
  return { l, v };
}

/** Crea o modifica una vista del luogo (riconosciuta per id o nome). Restituisce l'id. */
export async function upsertLocationView(storyId: string, locationId: string, input: LocationViewInput): Promise<string> {
  const { result } = await updateStory(storyId, (s) => {
    const l = location(s, locationId);
    const existing = l.views.find((v) => (input.id ? v.id === input.id : v.name.toLowerCase() === input.name.toLowerCase()));
    if (existing) {
      if (input.name.trim()) existing.name = input.name.trim();
      if (input.description !== undefined) existing.description = input.description;
      if (input.visual !== undefined) existing.visual = input.visual;
      addLog(s, "director", `Vista «${existing.name}» di ${l.name} aggiornata`);
      return existing.id;
    }
    let id = slugify(input.name) || "vista";
    while (l.views.some((v) => v.id === id)) id += "-2";
    l.views.push({ id, name: input.name.trim(), description: input.description ?? "", visual: input.visual ?? "", image: { status: "none", candidates: [] } });
    addLog(s, "director", `Nuova vista di ${l.name}: «${input.name}»`);
    return id;
  });
  return result;
}

/** Toglie una vista (le immagini restano su disco); le vignette che la usavano tornano all'immagine principale. */
export async function removeLocationView(storyId: string, locationId: string, viewId: string): Promise<void> {
  await updateStory(storyId, (s) => {
    const { l, v } = locationView(s, locationId, viewId);
    l.views = l.views.filter((x) => x !== v);
    for (const p of s.panels) if (p.locationId === locationId && p.locationViewId === viewId) p.locationViewId = undefined;
    addLog(s, "user", `Tolta la vista «${v.name}» di ${l.name}`);
  });
}

/**
 * Disegna le viste partendo dall'immagine principale del luogo: stesso posto,
 * cambia solo il punto di vista. Senza id: quelle che non hanno ancora un'immagine.
 */
export async function generateLocationViews(storyId: string, locationId: string, opts: { viewIds?: string[]; engine?: EngineId; quality?: Quality } = {}) {
  const cfg = getConfig();
  const engine = opts.engine ?? cfg.engine;
  const quality = opts.quality ?? cfg.defaultQuality;
  const targets: { id: string; name: string }[] = [];
  await updateStory(storyId, (s) => {
    if (!s.style) throw new Error("Prima definisci lo stile grafico");
    const l = location(s, locationId);
    const list = opts.viewIds ? l.views.filter((v) => opts.viewIds!.includes(v.id)) : l.views.filter((v) => !v.image.candidates.length);
    const missing = opts.viewIds?.find((id) => !l.views.some((v) => v.id === id));
    if (missing) throw new Error(`Vista ${missing} non trovata in ${l.name}`);
    for (const v of list) {
      v.image.status = "queued";
      v.image.queuedWith = { engine, quality, n: 1 };
      targets.push({ id: v.id, name: v.name });
    }
    if (targets.length) addLog(s, "character-designer", `Viste di ${l.name} in coda: ${targets.map((t) => t.name).join(", ")}`);
  });
  for (const t of targets) enqueue({ storyId, kind: "view", targetId: `${locationId}/${t.id}`, engine, quality, n: 1 });
  return { queued: targets.map((t) => t.name), engine, quality };
}

/**
 * Immagine dell'autore per una vista: diventa la versione in uso. Senza viewId
 * crea una vista nuova (nome dato o "Vista N"). Ridisegnandola, la chat la
 * riporta nello stile della storia.
 */
export async function addLocationViewImage(
  storyId: string,
  locationId: string,
  data: Buffer,
  opts: { viewId?: string; name?: string; label?: string } = {},
): Promise<{ viewId: string; version: ImageVersion }> {
  const before = await loadStory(storyId);
  const l = location(before, locationId);
  let viewId = opts.viewId;
  if (viewId) locationView(before, locationId, viewId);
  else viewId = await upsertLocationView(storyId, locationId, { name: opts.name?.trim() || `Vista ${l.views.length + 1}` });
  const version = await saveImageVersion(storyId, `locations/${locationId}/views/${viewId}`, data, {
    engine: "upload",
    model: "",
    quality: "",
    costUsd: 0,
    prompt: opts.label ?? "author upload",
    refs: [],
  });
  await updateStory(storyId, (s) => {
    const { l, v } = locationView(s, locationId, viewId!);
    v.image.candidates.push(version);
    v.image.approvedId = version.id;
    v.image.status = "approved";
    v.image.error = undefined;
    addLog(s, "user", `Immagine caricata per la vista «${v.name}» di ${l.name}`);
  });
  return { viewId, version };
}

/** Sceglie quale versione di una vista usare come riferimento. */
export async function selectLocationViewImage(storyId: string, locationId: string, viewId: string, imageId: string): Promise<void> {
  await updateStory(storyId, (s) => {
    const { v } = locationView(s, locationId, viewId);
    if (!v.image.candidates.some((c) => c.id === imageId)) throw new Error(`Immagine ${imageId} non tra le versioni di «${v.name}»`);
    v.image.approvedId = imageId;
    if (v.image.status !== "queued" && v.image.status !== "generating") v.image.status = "approved";
  });
}

/** Riordina le viste: gli id passati per primi, nell'ordine dato, poi le altre come erano. */
export async function orderLocationViews(storyId: string, locationId: string, ids: string[]): Promise<void> {
  await updateStory(storyId, (s) => {
    const l = location(s, locationId);
    const rank = (id: string) => (ids.includes(id) ? ids.indexOf(id) : ids.length + l.views.findIndex((v) => v.id === id));
    l.views = [...l.views].sort((a, b) => rank(a.id) - rank(b.id));
  });
}
