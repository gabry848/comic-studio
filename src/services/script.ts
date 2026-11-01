import { getTemplate, layoutStory, panelsOfPage, TEMPLATES } from "../layout.js";
import { Balloon, PanelCharacter, Scene, type PanelPatch, type SceneInput, type ScriptPageInput, type Story } from "../schemas.js";
import { addLog, loadStory, newId, updateStory } from "../store.js";

/** Sceneggiatura, vignette e impaginazione. */

/** Controlla che vignette e nuvolette usino personaggi e luoghi esistenti e testi di lunghezza ragionevole. */
export function validateRefs(s: Story): string[] {
  const warnings: string[] = [];
  const charIds = new Set(s.characters.map((c) => c.id));
  const locIds = new Set(s.locations.map((l) => l.id));
  for (const p of s.panels) {
    for (const c of p.characters) if (!charIds.has(c.characterId)) warnings.push(`p${p.page}.${p.index}: personaggio sconosciuto '${c.characterId}'`);
    if (p.locationId && !locIds.has(p.locationId)) warnings.push(`p${p.page}.${p.index}: luogo sconosciuto '${p.locationId}'`);
    if (p.locationViewId && !s.locations.find((l) => l.id === p.locationId)?.views.some((v) => v.id === p.locationViewId)) {
      warnings.push(`p${p.page}.${p.index}: vista '${p.locationViewId}' non trovata nel luogo '${p.locationId ?? "nessuno"}'`);
    }
    for (const b of p.balloons) {
      if (b.speakerId && !charIds.has(b.speakerId)) warnings.push(`p${p.page}.${p.index}: parlante sconosciuto '${b.speakerId}'`);
      if (b.text.length > 160) warnings.push(`p${p.page}.${p.index}: nuvoletta lunga (${b.text.length} caratteri), meglio dividerla`);
    }
    if (p.balloons.length > 4) warnings.push(`p${p.page}.${p.index}: ${p.balloons.length} nuvolette sono troppe per una vignetta`);
    const words = p.balloons.reduce((n, b) => n + wordCount(b.text), 0);
    if (words > 40) warnings.push(`p${p.page}.${p.index}: ${words} parole in una vignetta, il disegno non respira (meglio sotto le 35)`);
    // chi parla per primo a destra e chi risponde a sinistra: le nuvolette si leggono al contrario
    const speakers = [...new Set(p.balloons.filter((b) => b.type !== "caption" && b.type !== "sfx" && b.speakerId).map((b) => b.speakerId!))];
    const side = (id: string) => p.characters.find((c) => c.characterId === id)?.position;
    const first = speakers[0];
    const later = speakers.slice(1).find((id) => side(id) === "left");
    if (first && later && side(first) === "right") {
      const name = (id: string) => s.characters.find((c) => c.id === id)?.name ?? id;
      warnings.push(
        `p${p.page}.${p.index}: parla prima ${name(first)} (a destra) e poi ${name(later)} (a sinistra): le nuvolette si leggerebbero al contrario. Cambia chi apre lo scambio o le posizioni; se la mappa della scena lo vieta, dividi lo scambio su due vignette`,
      );
    }
    for (const c of p.characters) {
      if (c.expression && !/\s/.test(c.expression.trim())) warnings.push(`p${p.page}.${p.index}: espressione di '${c.characterId}' in una parola ('${c.expression}'): descrivila con sguardo, bocca, postura`);
    }
  }
  return [...warnings, ...validateContinuity(s)];
}

const wordCount = (t: string) => t.split(/\s+/).filter(Boolean).length;

/** Parole che dicono che un personaggio si gira (in inglese, come le azioni, o in italiano). */
const TURN_WORDS = /\b(turn(s|ed|ing)?|whirl\w*|spin(s|ning)?|spun|wheel(s|ed|ing)? (a)?round|pivot\w*|about-face|look\w* back|glanc\w* back|over (his|her|their|its) shoulder|si (volta|gira)|voltandosi|girandosi)\b/i;

/** Vignette in ordine di lettura. */
const ordered = (s: Story) => [...s.panels].sort((a, b) => a.page - b.page || a.index - b.index);

/**
 * Continuità tra scene: ogni vignetta in una scena nota, vestiti decisi e uguali
 * dentro la scena, giorni nuovi annunciati al lettore.
 */
export function validateContinuity(s: Story): string[] {
  if (!s.scenes.length) return s.panels.length > 12 ? ["nessuna scena definita: con scenes (giorno, ora, vestiti) i salti di tempo e i cambi d'abito restano coerenti"] : [];
  const warnings: string[] = [];
  const scenes = new Map(s.scenes.map((sc) => [sc.id, sc]));
  const outfitOk = (charId: string, outfitId: string) => s.characters.find((c) => c.id === charId)?.outfits.some((o) => o.id === outfitId);
  for (const sc of s.scenes) {
    for (const [charId, outfitId] of Object.entries(sc.outfits)) {
      if (!s.characters.some((c) => c.id === charId)) warnings.push(`scena ${sc.id}: personaggio sconosciuto '${charId}'`);
      else if (!outfitOk(charId, outfitId)) warnings.push(`scena ${sc.id}: '${charId}' non ha il vestito '${outfitId}'`);
    }
  }
  let prev: Scene | undefined;
  const undecided = new Set<string>();
  // ultimo vestito (scena, outfitId) di ogni personaggio principale, per "nuovo giorno = nuovo vestito"
  const lastOutfit = new Map<string, { day: number; outfit: string; scene: string }>();
  const repeated = new Set<string>();
  // ultimo lato (left/right) di ogni personaggio nella scena, per le inversioni di direzione
  const lastSide = new Map<string, { side: "left" | "right"; where: string }>();
  for (const sc of s.scenes) {
    const n = s.panels.filter((p) => p.sceneId === sc.id).length;
    if (n >= 3 && !sc.staging) warnings.push(`scena ${sc.id}: manca la mappa (staging) con chi sta a sinistra e a destra e da dove arriva l'azione: con ${n} vignette le direzioni si perdono`);
  }
  for (const p of ordered(s)) {
    const where = `p${p.page}.${p.index}`;
    if (!p.sceneId) {
      warnings.push(`${where}: vignetta senza scena (sceneId)`);
      continue;
    }
    const sc = scenes.get(p.sceneId);
    if (!sc) {
      warnings.push(`${where}: scena sconosciuta '${p.sceneId}'`);
      continue;
    }
    if (sc.locationId && p.locationId && sc.locationId !== p.locationId) warnings.push(`${where}: luogo diverso da quello della scena ${sc.id}`);
    for (const c of p.characters) {
      const ch = s.characters.find((x) => x.id === c.characterId);
      if (!ch || ch.role === "extra") continue;
      if (c.outfitId && sc.outfits[c.characterId] && c.outfitId !== sc.outfits[c.characterId]) {
        warnings.push(`${where}: ${ch.name} cambia vestito dentro la scena ${sc.id}: va mostrato il cambio o va spostato in una scena nuova`);
      }
      if (!sc.outfits[c.characterId] && ch.outfits.length > 1 && !undecided.has(`${sc.id}/${ch.id}`)) {
        undecided.add(`${sc.id}/${ch.id}`);
        warnings.push(`scena ${sc.id}: vestito di ${ch.name} non deciso (ha ${ch.outfits.length} vestiti)`);
      }
    }
    if (prev && sc.id !== prev.id) {
      const caption = p.balloons.some((b) => b.type === "caption");
      if (sc.day > prev.day && !caption) warnings.push(`${where}: inizia il giorno ${sc.day} (scena ${sc.id}) senza didascalia di tempo`);
      if (sc.day < prev.day && !caption) warnings.push(`${where}: si torna indietro al giorno ${sc.day} senza didascalia (flashback?)`);
      if (sc.day === prev.day && TIME_ORDER.indexOf(sc.time) < TIME_ORDER.indexOf(prev.time) && !caption) {
        warnings.push(`${where}: nello stesso giorno l'ora torna indietro (${prev.time} → ${sc.time}): giorno sbagliato o flashback senza didascalia`);
      }
    }
    for (const c of p.characters) {
      const ch = s.characters.find((x) => x.id === c.characterId);
      if (!ch || ch.role === "extra") continue;
      const outfit = c.outfitId ?? sc.outfits[ch.id] ?? "principale";
      const last = lastOutfit.get(ch.id);
      if (last && last.scene !== sc.id && sc.day > last.day && last.outfit === outfit && !repeated.has(`${ch.id}/${sc.day}`)) {
        repeated.add(`${ch.id}/${sc.day}`);
        warnings.push(`scena ${sc.id}: ${ch.name} indossa lo stesso vestito (${outfit}) del giorno ${last.day}: un giorno nuovo di solito vuole un cambio d'abito`);
      }
      lastOutfit.set(ch.id, { day: sc.day, outfit, scene: sc.id });
      if (c.facing !== "left" && c.facing !== "right") continue;
      const key = `${sc.id}/${ch.id}`;
      const side = lastSide.get(key);
      if (side && side.side !== c.facing && !TURN_WORDS.test(`${c.action} ${p.description} ${p.beat}`)) {
        warnings.push(
          `${where}: ${ch.name} passa dal lato ${side.side === "left" ? "sinistro" : "destro"} (${side.where}) a quello ${c.facing === "left" ? "sinistro" : "destro"} senza girarsi: se si gira, scrivilo nell'azione ("turns around"), altrimenti tieni lo stesso lato`,
        );
      }
      lastSide.set(key, { side: c.facing, where });
    }
    prev = sc;
  }
  return warnings;
}

/** Aggiunge o sostituisce scene per id; remove toglie quelle indicate (le vignette restano senza scena). */
export function mergeScenes(s: Story, scenes: SceneInput[] = [], remove: string[] = []) {
  for (const input of scenes) {
    const sc = Scene.parse(input);
    const i = s.scenes.findIndex((x) => x.id === sc.id);
    if (i >= 0) s.scenes[i] = sc;
    else s.scenes.push(sc);
  }
  if (remove.length) {
    s.scenes = s.scenes.filter((x) => !remove.includes(x.id));
    for (const p of s.panels) if (p.sceneId && remove.includes(p.sceneId)) p.sceneId = undefined;
  }
  s.scenes.sort((a, b) => a.day - b.day || TIME_ORDER.indexOf(a.time) - TIME_ORDER.indexOf(b.time));
}

const TIME_ORDER = Scene.shape.time.options;

/** Salva scene (giorno, ora, vestiti) senza toccare la sceneggiatura. */
export async function saveScenes(storyId: string, { scenes, remove }: { scenes?: SceneInput[]; remove?: string[] }) {
  let warnings: string[] = [];
  await updateStory(storyId, (s) => {
    mergeScenes(s, scenes, remove);
    warnings = validateContinuity(s);
    addLog(s, "continuity", `Scene aggiornate: ${(scenes ?? []).map((x) => x.id).join(", ") || "-"}${remove?.length ? `; tolte ${remove.join(", ")}` : ""}`);
  });
  return { warnings };
}

export interface SaveScriptInput {
  pages: ScriptPageInput[];
  scenes?: SceneInput[];
  mode?: "replace" | "append" | "pages";
  startPage?: number;
}

/**
 * Salva la sceneggiatura e calcola subito l'impaginazione. mode: 'replace'
 * sostituisce tutto, 'append' aggiunge tavole in coda, 'pages' sostituisce le
 * tavole a partire da startPage.
 */
export async function saveScript(storyId: string, { pages, scenes, mode = "replace", startPage }: SaveScriptInput) {
  let warnings: string[] = [];
  await updateStory(storyId, (s) => {
    let first = 1;
    if (mode === "replace") {
      s.pages = [];
      s.panels = [];
      if (scenes) s.scenes = [];
    } else if (mode === "append") {
      first = (s.pages.at(-1)?.number ?? 0) + 1;
    } else {
      first = startPage ?? 1;
      const replaced = new Set(pages.map((_, i) => first + i));
      s.pages = s.pages.filter((p) => !replaced.has(p.number));
      s.panels = s.panels.filter((p) => !replaced.has(p.page));
    }
    pages.forEach((pg, i) => {
      const number = first + i;
      if (pg.templateId) {
        const t = getTemplate(pg.templateId);
        if (t.cells.length !== pg.panels.length) {
          throw new Error(`Tavola ${number}: il template ${t.id} ha ${t.cells.length} vignette ma ne hai scritte ${pg.panels.length}`);
        }
      }
      s.pages.push({ number, templateId: pg.templateId, slots: {}, useSheet: false });
      pg.panels.forEach((p, j) => {
        s.panels.push({
          id: newId("pnl"),
          page: number,
          index: j + 1,
          size: p.size ?? "normal",
          shot: p.shot ?? "",
          description: p.description,
          beat: p.beat ?? "",
          sceneId: p.sceneId,
          characters: (p.characters ?? []).map((c) => PanelCharacter.parse(c)),
          locationId: p.locationId,
          locationViewId: p.locationViewId,
          lighting: p.lighting ?? "",
          mood: p.mood ?? "",
          motion: p.motion || undefined,
          freeSpace: p.freeSpace,
          balloons: (p.balloons ?? []).map((b) => Balloon.parse(b)),
          continuity: p.continuity ?? true,
          extraPrompt: p.extraPrompt ?? "",
          status: "draft",
          versions: [],
        });
      });
    });
    s.pages.sort((a, b) => a.number - b.number);
    mergeScenes(s, scenes);
    layoutStory(s);
    warnings = validateRefs(s);
    s.phase = s.characters.some((c) => c.role !== "extra" && !c.sheet.approvedId) ? "design" : "storyboard";
    addLog(s, "screenwriter", `Sceneggiatura salvata: ${pages.length} tavole, ${pages.reduce((a, p) => a + p.panels.length, 0)} vignette`);
  });
  const story = await loadStory(storyId);
  const layout = story.pages.map((pg) => ({ page: pg.number, template: pg.templateId, panels: panelsOfPage(story, pg.number).map((p) => p.id) }));
  return { layout, warnings };
}

/**
 * Modifica una vignetta senza rigenerarla. Se cambia il peso la tavola viene
 * reimpaginata. bakedLettering = le nuvolette cambiate sono disegnate nell'immagine.
 */
export async function updatePanel(storyId: string, panelId: string, patch: PanelPatch, actor = "director") {
  let bakedLettering = false;
  await updateStory(storyId, (s) => {
    const p = s.panels.find((p) => p.id === panelId);
    if (!p) throw new Error(`Vignetta ${panelId} non trovata`);
    if (patch.selectedVersionId && !p.versions.some((v) => v.id === patch.selectedVersionId)) {
      throw new Error(`Versione ${patch.selectedVersionId} non trovata`);
    }
    const resize = patch.size && patch.size !== p.size;
    for (const [k, v] of Object.entries(patch)) if (v !== undefined) (p as Record<string, unknown>)[k] = v;
    // la vista appartiene al luogo: "" la toglie, e cambiando luogo non vale più
    if (patch.locationViewId) {
      const l = s.locations.find((x) => x.id === p.locationId);
      if (!l?.views.some((v) => v.id === patch.locationViewId)) throw new Error(`Vista ${patch.locationViewId} non trovata nel luogo della vignetta`);
    } else if (patch.locationViewId === "" || (patch.locationId !== undefined && !s.locations.find((x) => x.id === p.locationId)?.views.some((v) => v.id === p.locationViewId))) {
      p.locationViewId = undefined;
    }
    if (resize) {
      const page = s.pages.find((pg) => pg.number === p.page);
      if (page) page.templateId = undefined;
      layoutStory(s);
    }
    const changed = Object.keys(patch).filter((k) => (patch as Record<string, unknown>)[k] !== undefined);
    addLog(s, actor, `Modificata vignetta p${p.page}.${p.index}: ${changed.join(", ")}`);
    const v = p.versions.find((x) => x.id === p.selectedVersionId) ?? p.versions.at(-1);
    bakedLettering = Boolean(patch.balloons && v?.lettering === "model");
  });
  return { bakedLettering };
}

export function listTemplates(panels?: number) {
  return TEMPLATES.filter((t) => !panels || t.cells.length === panels).map((t) => ({
    id: t.id,
    panels: t.cells.length,
    sizes: t.cells.map((c) => c.size),
    description: t.description,
  }));
}

/** Imposta il template di una tavola, o ricalcola tutto se mancano page/templateId. */
export async function applyLayout(storyId: string, layout: { page?: number; templateId?: string }) {
  const { result } = await updateStory(storyId, (s) => setLayout(s, layout));
  return result;
}

/** Impagina la storia, con il template indicato per una tavola (senza salvare: serve anche alle anteprime). */
export function setLayout(s: Story, { page, templateId }: { page?: number; templateId?: string }) {
  if (page !== undefined) {
    const pg = s.pages.find((p) => p.number === page);
    if (!pg) throw new Error(`Tavola ${page} non trovata`);
    if (templateId) {
      const t = getTemplate(templateId);
      const n = panelsOfPage(s, page).length;
      if (t.cells.length !== n) throw new Error(`Il template ${templateId} ha ${t.cells.length} vignette, la tavola ne ha ${n}`);
    }
    pg.templateId = templateId;
  }
  return layoutStory(s);
}
