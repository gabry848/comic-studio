import { getTemplate, layoutStory, panelsOfPage, TEMPLATES } from "../layout.js";
import { Balloon, PanelCharacter, type PanelPatch, type ScriptPageInput, type Story } from "../schemas.js";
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
    for (const b of p.balloons) {
      if (b.speakerId && !charIds.has(b.speakerId)) warnings.push(`p${p.page}.${p.index}: parlante sconosciuto '${b.speakerId}'`);
      if (b.text.length > 160) warnings.push(`p${p.page}.${p.index}: nuvoletta lunga (${b.text.length} caratteri), meglio dividerla`);
    }
    if (p.balloons.length > 4) warnings.push(`p${p.page}.${p.index}: ${p.balloons.length} nuvolette sono troppe per una vignetta`);
  }
  return warnings;
}

export interface SaveScriptInput {
  pages: ScriptPageInput[];
  mode?: "replace" | "append" | "pages";
  startPage?: number;
}

/**
 * Salva la sceneggiatura e calcola subito l'impaginazione. mode: 'replace'
 * sostituisce tutto, 'append' aggiunge tavole in coda, 'pages' sostituisce le
 * tavole a partire da startPage.
 */
export async function saveScript(storyId: string, { pages, mode = "replace", startPage }: SaveScriptInput) {
  let warnings: string[] = [];
  await updateStory(storyId, (s) => {
    let first = 1;
    if (mode === "replace") {
      s.pages = [];
      s.panels = [];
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
          characters: (p.characters ?? []).map((c) => PanelCharacter.parse(c)),
          locationId: p.locationId,
          lighting: p.lighting ?? "",
          mood: p.mood ?? "",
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
export async function applyLayout(storyId: string, { page, templateId }: { page?: number; templateId?: string }) {
  const { result } = await updateStory(storyId, (s) => {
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
  });
  return result;
}
