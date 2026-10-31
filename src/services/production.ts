import { getConfig, type EngineId, type Quality } from "../config.js";
import { cancelStoryJobs, enqueue, PRODUCTION_JOBS, waitForIdle } from "../jobs.js";
import { usableImage } from "../prompts.js";
import { productionSummary } from "../snapshot.js";
import { addLog, loadStory, updateStory } from "../store.js";

/** Thumbnail, produzione delle vignette, QA e tavole intere. */

export interface ImageOptions {
  engine?: EngineId;
  quality?: Quality;
  model?: string;
  lettering?: "model" | "code";
}

export interface QueuePanelsOptions extends ImageOptions {
  panelIds?: string[];
  pages?: number[];
  onlyMissing?: boolean;
  kind: "panel" | "thumb";
}

/** Mette in coda vignette o thumbnail in ordine di lettura; i job partono dopo il salvataggio. */
export async function queuePanels(storyId: string, opts: QueuePanelsOptions) {
  const cfg = getConfig();
  const engine = opts.engine ?? cfg.engine;
  const quality = opts.quality ?? (opts.kind === "thumb" ? cfg.thumbQuality : cfg.defaultQuality);
  const onlyMissing = opts.onlyMissing ?? true;
  const queued: string[] = [];
  const warnings: string[] = [];
  await updateStory(storyId, (s) => {
    let targets = s.panels;
    if (opts.panelIds?.length) targets = targets.filter((p) => opts.panelIds!.includes(p.id));
    if (opts.pages?.length) targets = targets.filter((p) => opts.pages!.includes(p.page));
    if (onlyMissing) {
      targets = targets.filter((p) => (opts.kind === "thumb" ? !p.thumb : p.versions.length === 0 || p.status === "failed"));
    }
    if (opts.kind === "panel") {
      const missingSheets = s.characters.filter((c) => c.role !== "extra" && !usableImage(c.sheet));
      if (missingSheets.length) warnings.push(`Senza model sheet: ${missingSheets.map((c) => c.name).join(", ")} → coerenza a rischio`);
      const unapproved = s.characters.filter((c) => c.role !== "extra" && usableImage(c.sheet) && !c.sheet.approvedId);
      if (unapproved.length) warnings.push(`Model sheet non approvate (uso la prima proposta): ${unapproved.map((c) => c.name).join(", ")}`);
    }
    const ordered = [...targets].sort((a, b) => a.page - b.page || a.index - b.index);
    for (const p of ordered) {
      if (opts.kind === "panel") {
        p.status = "queued";
        p.queuedWith = { engine, quality, model: opts.model, lettering: opts.lettering };
      }
      queued.push(p.id);
    }
    if (opts.kind === "panel" && queued.length) s.phase = "production";
    if (queued.length) addLog(s, "director", `${opts.kind === "thumb" ? "Thumbnail" : "Vignette"} in coda: ${queued.length} (${engine}, ${quality})`);
  });
  for (const id of queued) {
    enqueue({ storyId, kind: opts.kind, targetId: id, engine, quality, model: opts.model, lettering: opts.lettering });
  }
  return { queued, warnings, engine, quality };
}

export function generateThumbnails(storyId: string, opts: Omit<QueuePanelsOptions, "kind" | "quality" | "model" | "lettering"> = {}) {
  return queuePanels(storyId, { ...opts, kind: "thumb" });
}

export function startProduction(storyId: string, opts: Omit<QueuePanelsOptions, "kind"> = {}) {
  return queuePanels(storyId, { ...opts, kind: "panel" });
}

/** Avanzamento della produzione; con waitSeconds attende che la coda della storia si svuoti. */
export async function productionStatus(storyId: string, waitSeconds = 0) {
  if (waitSeconds > 0) await waitForIdle(storyId, waitSeconds * 1000);
  return productionSummary(await loadStory(storyId));
}

/** Ferma la produzione: annulla vignette e tavole in coda, non copertine, personaggi o vestiti. */
export function cancelProduction(storyId: string): Promise<number> {
  return cancelStoryJobs(storyId, PRODUCTION_JOBS);
}

function appendFix(extraPrompt: string, fix: string): string {
  return [extraPrompt, `Correction: ${fix}`].filter(Boolean).join(" ");
}

/** Rigenera una vignetta (le versioni precedenti restano); fix si aggiunge alle note del prompt. */
export async function regeneratePanel(storyId: string, panelId: string, opts: ImageOptions & { fix?: string } = {}) {
  const cfg = getConfig();
  const engine = opts.engine ?? cfg.engine;
  const quality = opts.quality ?? cfg.defaultQuality;
  await updateStory(storyId, (s) => {
    const p = s.panels.find((p) => p.id === panelId);
    if (!p) throw new Error(`Vignetta ${panelId} non trovata`);
    if (opts.fix) p.extraPrompt = appendFix(p.extraPrompt, opts.fix);
    p.status = "queued";
    p.queuedWith = { engine, quality, model: opts.model, lettering: opts.lettering };
    addLog(s, "director", `Rigenero p${p.page}.${p.index}${opts.fix ? `: ${opts.fix}` : ""}`);
  });
  enqueue({ storyId, kind: "panel", targetId: panelId, engine, quality, model: opts.model, lettering: opts.lettering });
}

export interface ReviewInput {
  ok: boolean;
  notes: string;
  autoFix?: boolean;
  fix?: string;
}

/**
 * Esito del QA. ok=true approva; ok=false con autoFix rimette in coda con la
 * correzione (massimo 3 tentativi), poi la vignetta resta in 'review' per l'utente.
 */
export async function reviewPanel(storyId: string, panelId: string, { ok: passed, notes, autoFix = true, fix }: ReviewInput) {
  const cfg = getConfig();
  let message = "";
  let requeue = false;
  await updateStory(storyId, (s) => {
    const p = s.panels.find((p) => p.id === panelId);
    if (!p) throw new Error(`Vignetta ${panelId} non trovata`);
    const attempt = (p.qa?.attempt ?? 0) + 1;
    // p.qa resta anche dopo la rigenerazione: conserva il numero di tentativi
    p.qa = { ok: passed, notes, at: new Date().toISOString(), attempt };
    if (passed) {
      p.status = "approved";
      message = `p${p.page}.${p.index} approvata.`;
    } else if (autoFix && attempt < 3) {
      if (fix) p.extraPrompt = appendFix(p.extraPrompt, fix);
      p.status = "queued";
      p.queuedWith = { engine: cfg.engine, quality: cfg.defaultQuality };
      requeue = true;
      message = `p${p.page}.${p.index} rimessa in coda (tentativo ${attempt + 1}).`;
    } else {
      p.status = "review";
      message = `p${p.page}.${p.index} non approvata dopo ${attempt} controlli: decide l'utente.`;
    }
    addLog(s, "panel-qa", `${message} ${notes}`);
  });
  if (requeue) enqueue({ storyId, kind: "panel", targetId: panelId, engine: cfg.engine, quality: cfg.defaultQuality });
  return { message, requeued: requeue };
}

/** Mette in coda l'intera tavola come immagine unica (modello per le tavole). */
export async function generatePageSheet(
  storyId: string,
  { page, lettering = "model", quality = "high", model, engine }: { page: number; lettering?: "none" | "model"; quality?: Quality; model?: string; engine?: EngineId },
) {
  const cfg = getConfig();
  const s = await loadStory(storyId);
  if (!s.pages.some((p) => p.number === page)) throw new Error(`Tavola ${page} non trovata`);
  const eng = engine ?? cfg.engine;
  const usedModel = model ?? (eng === "openai" ? cfg.openai.pageModel : undefined);
  enqueue({ storyId, kind: "page", targetId: String(page), engine: eng, quality, model: usedModel, lettering });
  return { engine: eng, model: usedModel, quality, lettering };
}

export async function usePageSheet(storyId: string, page: number, useSheet: boolean): Promise<void> {
  await updateStory(storyId, (s) => {
    const pg = s.pages.find((p) => p.number === page);
    if (!pg) throw new Error(`Tavola ${page} non trovata`);
    if (useSheet && !pg.sheet) throw new Error("Questa tavola non ha un'immagine intera: usa page_sheet_generate");
    pg.useSheet = useSheet;
  });
}
