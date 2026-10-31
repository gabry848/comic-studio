import { BudgetExceededError } from "./budget.js";
import { getConfig, type EngineId, type Quality } from "./config.js";
import { EngineError, getEngine, type ImageEngine } from "./engines/index.js";
import { loadRef, saveImageVersion } from "./images.js";
import { basisOf } from "./deps.js";
import { generationSize, pageAspect, panelGenerationSize } from "./layout.js";
import {
  characterSheetPackage,
  coverPackage,
  locationPackage,
  locationViewPackage,
  narrativeImagePrompt,
  outfitPackage,
  pageSheetPackage,
  panelPackage,
  styleSamplePrompt,
  usableImage,
  type GenPackage,
} from "./prompts.js";
import type { ImageVersion, QueuedWith, Story, VisualAsset } from "./schemas.js";
import { addLog, listStories, loadStory, newId, updateStory } from "./store.js";
import { outfitsToDraw } from "./wardrobe.js";

/**
 * Coda di generazione in background. Le chiamate MCP rispondono subito con
 * gli id dei job; il lavoro continua anche se la chat è chiusa. Lo stato
 * duraturo vive nella Bibbia (status di vignette/asset), così al riavvio
 * il server riprende i lavori rimasti in sospeso.
 */

export type JobKind = "panel" | "thumb" | "character" | "location" | "view" | "page" | "style" | "narrative" | "outfit" | "cover";

export interface Job {
  id: string;
  storyId: string;
  kind: JobKind;
  targetId: string;
  engine: EngineId;
  quality: Quality;
  model?: string;
  n?: number;
  /** pagine: "none" | "model"; vignette: "code" | "model" (default da storia/config) */
  lettering?: "none" | "model" | "code";
  /** personaggi, luoghi e prove di stile: approva subito la prima immagine generata */
  autoApprove?: boolean;
  /** personaggi: parte dalla model sheet attuale e cambia solo ciò che dicono le note */
  keepIdentity?: boolean;
  status: "queued" | "running" | "done" | "failed" | "cancelled";
  error?: string;
  attempts: number;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  costUsd?: number;
}

/** Cosa è cambiato nella coda: un job (o tutti quelli di una storia, se manca jobId). */
export interface QueueEvent {
  storyId: string;
  jobId?: string;
  kind?: JobKind;
  targetId?: string;
  status?: Job["status"];
}

const jobs = new Map<string, Job>();
const queue: string[] = [];
const running = new Map<EngineId, number>();
const listeners = new Set<(e: QueueEvent) => void>();

export function onQueueChange(fn: (e: QueueEvent) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify(e: QueueEvent) {
  for (const fn of listeners) fn(e);
}

function jobEvent(job: Job): QueueEvent {
  return { storyId: job.storyId, jobId: job.id, kind: job.kind, targetId: job.targetId, status: job.status };
}

export function enqueue(input: Omit<Job, "id" | "status" | "attempts" | "createdAt">): Job {
  // evita duplicati: stesso bersaglio già in coda o in corso
  for (const j of jobs.values()) {
    if (j.storyId === input.storyId && j.kind === input.kind && j.targetId === input.targetId && (j.status === "queued" || j.status === "running")) {
      return j;
    }
  }
  const job: Job = { ...input, id: newId("job"), status: "queued", attempts: 0, createdAt: new Date().toISOString() };
  jobs.set(job.id, job);
  queue.push(job.id);
  queueMicrotask(pump);
  notify(jobEvent(job));
  return job;
}

export function listJobs(storyId?: string): Job[] {
  return [...jobs.values()].filter((j) => !storyId || j.storyId === storyId);
}

/** Lavori di produzione: vignette e tavole intere (non copertine, personaggi, vestiti, bozzetti...). */
export const PRODUCTION_JOBS: JobKind[] = ["panel", "page"];

/** Riepilogo dei lavori della storia; kinds limita ai tipi indicati (es. PRODUCTION_JOBS). */
export function jobSummary(storyId: string, kinds?: JobKind[]) {
  const list = listJobs(storyId).filter((j) => !kinds || kinds.includes(j.kind));
  const by = (s: Job["status"]) => list.filter((j) => j.status === s).length;
  return {
    queued: by("queued"),
    running: by("running"),
    done: by("done"),
    failed: by("failed"),
    cancelled: by("cancelled"),
    costUsd: Number(list.reduce((a, j) => a + (j.costUsd ?? 0), 0).toFixed(4)),
    recentErrors: list
      .filter((j) => j.status === "failed")
      .slice(-5)
      .map((j) => ({ kind: j.kind, targetId: j.targetId, error: j.error })),
  };
}

/** Annulla i lavori in coda della storia; kinds limita ai tipi indicati. */
export async function cancelStoryJobs(storyId: string, kinds?: JobKind[]): Promise<number> {
  let n = 0;
  const cancelled: Job[] = [];
  for (const j of jobs.values()) {
    if (j.storyId === storyId && j.status === "queued" && (!kinds || kinds.includes(j.kind))) {
      j.status = "cancelled";
      j.finishedAt = new Date().toISOString();
      cancelled.push(j);
      n++;
    }
  }
  for (let i = queue.length - 1; i >= 0; i--) {
    if (jobs.get(queue[i]!)?.status === "cancelled") queue.splice(i, 1);
  }
  if (cancelled.length) {
    await updateStory(storyId, (s) => {
      for (const j of cancelled) resetTargetStatus(s, j);
      addLog(s, "studio", `Annullati ${cancelled.length} lavori in coda`);
    });
  }
  notify({ storyId });
  return n;
}

/** L'immagine (VisualAsset) che un job aggiorna; per vignette e tavole non c'è. targetId di outfit = "<personaggio>/<vestito>", di view = "<luogo>/<vista>". */
function assetOf(s: Story, kind: JobKind, targetId: string): VisualAsset | undefined {
  switch (kind) {
    case "character":
      return s.characters.find((c) => c.id === targetId)?.sheet;
    case "location":
      return s.locations.find((l) => l.id === targetId)?.image;
    case "view": {
      const [lid, vid] = targetId.split("/");
      return s.locations.find((l) => l.id === lid)?.views.find((v) => v.id === vid)?.image;
    }
    case "style":
      return s.styleSamples;
    case "narrative":
      return s.narrativeImage;
    case "cover":
      return s.cover;
    case "outfit": {
      const [cid, oid] = targetId.split("/");
      return s.characters.find((c) => c.id === cid)?.outfits.find((o) => o.id === oid)?.image;
    }
    default:
      return undefined;
  }
}

function resetTargetStatus(s: Story, j: Job) {
  if (j.kind === "panel") {
    const p = s.panels.find((p) => p.id === j.targetId);
    if (p && (p.status === "queued" || p.status === "generating")) p.status = p.versions.length ? "review" : "draft";
    return;
  }
  const a = assetOf(s, j.kind, j.targetId);
  if (a && (a.status === "queued" || a.status === "generating")) a.status = a.candidates.length ? "ready" : "none";
}

function pump() {
  for (let i = 0; i < queue.length; i++) {
    const job = jobs.get(queue[i]!);
    if (!job || job.status !== "queued") {
      queue.splice(i--, 1);
      continue;
    }
    const engine = getEngine(job.engine);
    const busy = running.get(job.engine) ?? 0;
    if (busy >= engine.concurrency) continue;
    queue.splice(i--, 1);
    running.set(job.engine, busy + 1);
    job.status = "running";
    job.startedAt = new Date().toISOString();
    notify(jobEvent(job));
    void execute(job, engine).finally(() => {
      running.set(job.engine, (running.get(job.engine) ?? 1) - 1);
      notify(jobEvent(job));
      pump();
    });
  }
}

async function execute(job: Job, engine: ImageEngine): Promise<void> {
  const maxAttempts = 2;
  while (job.attempts < maxAttempts) {
    job.attempts++;
    try {
      job.costUsd = await runJob(job, engine);
      job.status = "done";
      job.finishedAt = new Date().toISOString();
      return;
    } catch (e) {
      const err = e as Error;
      const retry = e instanceof EngineError && e.retryable && job.attempts < maxAttempts;
      if (retry) continue;
      job.status = "failed";
      job.error = err.message;
      job.finishedAt = new Date().toISOString();
      await markFailed(job, err.message).catch(() => undefined);
      if (e instanceof BudgetExceededError) {
        // budget finito: fermiamo il resto della coda della stessa storia sui motori a pagamento
        for (const other of jobs.values()) {
          if (other.status === "queued" && other.engine === "openai") {
            other.status = "cancelled";
            other.error = "Annullato: budget esaurito";
          }
        }
      }
      return;
    }
  }
}

async function markFailed(job: Job, message: string) {
  await updateStory(job.storyId, (s) => {
    if (job.kind === "panel") {
      const p = s.panels.find((p) => p.id === job.targetId);
      if (p) {
        p.status = "failed";
        p.error = message;
      }
    } else {
      const a = assetOf(s, job.kind, job.targetId);
      if (a) {
        a.status = "failed";
        a.error = message;
      }
    }
    addLog(s, "studio", `Errore ${job.kind} ${job.targetId}: ${message}`);
  });
}

async function setStatus(job: Job, status: "generating") {
  await updateStory(job.storyId, (s) => {
    if (job.kind === "panel") {
      const p = s.panels.find((p) => p.id === job.targetId);
      if (p) p.status = status;
    } else {
      const a = assetOf(s, job.kind, job.targetId);
      if (a) a.status = status;
    }
  });
}

async function generate(job: Job, engine: ImageEngine, story: Story, pkg: GenPackage, size: { width: number; height: number }, n: number, purpose: Parameters<ImageEngine["generate"]>[0]["purpose"]) {
  const refs = engine.supportsRefs
    ? await Promise.all(pkg.refs.map((r) => loadRef(story.id, r.file, r.label)))
    : [];
  return engine.generate({
    prompt: pkg.prompt,
    width: size.width,
    height: size.height,
    quality: job.quality,
    refs,
    n,
    model: job.model,
    purpose,
    meta: { storyId: story.id, target: `${job.kind}:${job.targetId}` },
  });
}

async function runJob(job: Job, engine: ImageEngine): Promise<number> {
  if (job.kind !== "thumb" && job.kind !== "page") await setStatus(job, "generating");
  const story = await loadStory(job.storyId);
  const meta = (pkgPrompt: string, refs: string[], model: string, cost: number, deps?: Record<string, unknown>) => ({
    engine: engine.id,
    model,
    quality: job.quality,
    costUsd: cost,
    prompt: pkgPrompt,
    refs,
    basis: basisOf(deps),
  });

  switch (job.kind) {
    case "panel":
    case "thumb": {
      const panel = story.panels.find((p) => p.id === job.targetId);
      if (!panel) throw new Error(`Vignetta ${job.targetId} non trovata`);
      const isThumb = job.kind === "thumb";
      const size = panelGenerationSize(story, panel, isThumb);
      // i thumbnail restano senza testo (bozze economiche); le vignette finali seguono la modalità di lettering
      const letteringMode = isThumb ? "code" : (job.lettering ?? story.preferences.lettering ?? getConfig().lettering);
      const withModelLettering = letteringMode === "model" && panel.balloons.length > 0;
      const pkg = panelPackage(story, panel, { withRefs: !isThumb, lettering: withModelLettering ? "model" : "none", ...size });
      const res = await generate(job, engine, story, pkg, size, 1, isThumb ? "thumb" : "panel");
      const version = await saveImageVersion(story.id, isThumb ? "thumbs" : `panels/${panel.id}`, res.images[0]!, {
        ...meta(pkg.prompt, pkg.refs.map((r) => r.file), res.model, res.costUsd, pkg.deps),
        lettering: withModelLettering ? "model" : "none",
      });
      await updateStory(story.id, (s) => {
        const p = s.panels.find((p) => p.id === panel.id);
        if (!p) return;
        if (isThumb) {
          p.thumb = version;
        } else {
          p.versions.push(version);
          p.selectedVersionId = version.id;
          p.status = "review";
          p.error = undefined;
          // p.qa resta: conserva il numero di tentativi del QA (evita cicli infiniti)
        }
        addLog(s, "studio", `${isThumb ? "Thumbnail" : "Vignetta"} p${p.page}.${p.index} generata ($${res.costUsd.toFixed(3)})`);
      });
      return res.costUsd;
    }
    case "character": {
      const c = story.characters.find((c) => c.id === job.targetId);
      if (!c) throw new Error(`Personaggio ${job.targetId} non trovato`);
      const pkg = characterSheetPackage(story, c, { keepIdentity: job.keepIdentity });
      const res = await generate(job, engine, story, pkg, { width: 1536, height: 1024 }, job.n ?? 2, "character");
      const versions: ImageVersion[] = [];
      for (const img of res.images) {
        versions.push(
          await saveImageVersion(story.id, `characters/${c.id}`, img, meta(pkg.prompt, pkg.refs.map((r) => r.file), res.model, res.costUsd / res.images.length, pkg.deps)),
        );
      }
      await updateStory(story.id, (s) => {
        const ch = s.characters.find((x) => x.id === c.id);
        if (!ch) return;
        ch.sheet.candidates.push(...versions);
        if (job.autoApprove && versions[0]) ch.sheet.approvedId = versions[0].id;
        ch.sheet.status = ch.sheet.approvedId ? "approved" : "ready";
        ch.sheet.error = undefined;
        addLog(s, "studio", `Model sheet di ${ch.name}: ${versions.length} proposte`);
      });
      if (job.autoApprove && versions[0]) await syncWardrobe(story.id, c.id, { engine: job.engine as EngineId, quality: job.quality as Quality });
      return res.costUsd;
    }
    case "location": {
      const l = story.locations.find((l) => l.id === job.targetId);
      if (!l) throw new Error(`Luogo ${job.targetId} non trovato`);
      const pkg = locationPackage(story, l);
      const res = await generate(job, engine, story, pkg, { width: 1536, height: 1024 }, job.n ?? 1, "location");
      const versions: ImageVersion[] = [];
      for (const img of res.images) {
        versions.push(
          await saveImageVersion(story.id, `locations/${l.id}`, img, meta(pkg.prompt, pkg.refs.map((r) => r.file), res.model, res.costUsd / res.images.length, pkg.deps)),
        );
      }
      await updateStory(story.id, (s) => {
        const loc = s.locations.find((x) => x.id === l.id);
        if (!loc) return;
        loc.image.candidates.push(...versions);
        if (job.autoApprove && versions[0]) loc.image.approvedId = versions[0].id;
        loc.image.status = loc.image.approvedId ? "approved" : "ready";
        loc.image.error = undefined;
        addLog(s, "studio", `Luogo ${loc.name}: ${versions.length} proposte`);
      });
      return res.costUsd;
    }
    case "view": {
      const [lid, vid] = job.targetId.split("/");
      const l = story.locations.find((x) => x.id === lid);
      const v = l?.views.find((x) => x.id === vid);
      if (!l || !v) throw new Error(`Vista ${job.targetId} non trovata`);
      const pkg = locationViewPackage(story, l, v);
      const res = await generate(job, engine, story, pkg, { width: 1536, height: 1024 }, 1, "location");
      const version = await saveImageVersion(story.id, `locations/${l.id}/views/${v.id}`, res.images[0]!, meta(pkg.prompt, pkg.refs.map((r) => r.file), res.model, res.costUsd));
      // come per i vestiti, l'ultima disegnata è quella in uso: le precedenti restano tra le versioni
      await updateStory(story.id, (s) => {
        const a = assetOf(s, "view", job.targetId);
        if (!a) return;
        a.candidates.push(version);
        a.approvedId = version.id;
        a.status = "approved";
        a.error = undefined;
        addLog(s, "studio", `Vista «${v.name}» di ${l.name} disegnata ($${res.costUsd.toFixed(3)})`);
      });
      return res.costUsd;
    }
    case "page": {
      const pageNumber = Number(job.targetId);
      const size = generationSize(pageAspect(story), Number(process.env.COMIC_PAGE_LONG_SIDE ?? 2048));
      const pageLettering = job.lettering === "none" || job.lettering === "code" ? "none" : "model";
      const pkg = pageSheetPackage(story, pageNumber, { lettering: pageLettering, withRefs: engine.supportsRefs, ...size });
      const res = await generate(job, engine, story, pkg, size, 1, "page");
      const version = await saveImageVersion(story.id, `pages/${pageNumber}`, res.images[0]!, {
        ...meta(pkg.prompt, pkg.refs.map((r) => r.file), res.model, res.costUsd),
        lettering: pageLettering,
      });
      await updateStory(story.id, (s) => {
        const page = s.pages.find((p) => p.number === pageNumber);
        if (!page) return;
        page.sheet = version;
        page.useSheet = true;
        addLog(s, "studio", `Tavola ${pageNumber} generata intera con ${res.model} ($${res.costUsd.toFixed(3)})`);
      });
      return res.costUsd;
    }
    case "outfit": {
      const [cid, oid] = job.targetId.split("/");
      const c = story.characters.find((x) => x.id === cid);
      if (!c) throw new Error(`Personaggio ${cid} non trovato`);
      const outfit = c.outfits.find((o) => o.id === oid);
      if (!outfit) throw new Error(`Vestito ${oid} non trovato`);
      // il vestito di base si disegna sulla sua versione, gli altri su quella attuale
      const sheet = outfit.baseOf ? c.sheet.candidates.find((v) => v.id === outfit.baseOf) : usableImage(c.sheet);
      const pkg = outfitPackage(story, c, outfit, sheet);
      const res = await generate(job, engine, story, pkg, { width: 1536, height: 1024 }, 1, "character");
      const dir = `characters/${c.id}/outfits/${outfit.id}`;
      // legato alla versione della model sheet usata come identità: cambiando versione si vedono i suoi vestiti
      const version = await saveImageVersion(story.id, dir, res.images[0]!, {
        ...meta(pkg.prompt, pkg.refs.map((r) => r.file), res.model, res.costUsd),
        basedOn: sheet?.id,
      });
      await updateStory(story.id, (s) => {
        const a = assetOf(s, job.kind, job.targetId);
        if (!a) return;
        a.candidates.push(version);
        a.approvedId = version.id;
        a.status = "approved";
        a.error = undefined;
        addLog(s, "studio", `Vestito «${outfit.name}» di ${c.name} disegnato ($${res.costUsd.toFixed(3)})`);
      });
      return res.costUsd;
    }
    case "style": {
      // targetId = soggetto della prova (testo libero), "" per quello automatico
      const prompt = styleSamplePrompt(story, job.targetId);
      const res = await generate(job, engine, story, { prompt, refs: [] }, generationSize(4 / 3, 1024), job.n ?? 1, "thumb");
      const versions: ImageVersion[] = [];
      for (const img of res.images) {
        versions.push(await saveImageVersion(story.id, "style", img, meta(prompt, [], res.model, res.costUsd / res.images.length)));
      }
      await updateStory(story.id, (s) => {
        s.styleSamples.candidates.push(...versions);
        if (job.autoApprove && versions[0]) s.styleSamples.approvedId = versions[0].id;
        s.styleSamples.status = s.styleSamples.approvedId ? "approved" : "ready";
        s.styleSamples.error = undefined;
        addLog(s, "studio", `Prove di stile: ${versions.length} ($${res.costUsd.toFixed(3)})`);
      });
      return res.costUsd;
    }
    case "narrative": {
      // targetId = cosa mostra l'immagine (testo libero), "" per quella automatica; l'ultima disegnata è l'immagine dello stile
      const prompt = narrativeImagePrompt(story, job.targetId);
      const res = await generate(job, engine, story, { prompt, refs: [] }, generationSize(4 / 5, 1280), 1, "test");
      const version = await saveImageVersion(story.id, "narrative", res.images[0]!, meta(prompt, [], res.model, res.costUsd));
      await updateStory(story.id, (s) => {
        s.narrativeImage.candidates.push(version);
        s.narrativeImage.approvedId = version.id;
        s.narrativeImage.status = "approved";
        s.narrativeImage.error = undefined;
        addLog(s, "studio", `Immagine dello stile narrativo ($${res.costUsd.toFixed(3)})`);
      });
      return res.costUsd;
    }
    case "cover": {
      // copertina della storia: i riferimenti (cast, luoghi, immagini dell'utente) sono tutti nella cartella della storia
      const spec = story.coverSpec ?? { brief: "", characterIds: [], locationIds: [], refFiles: [], title: true };
      const logline = story.pitches.find((p) => p.id === story.selectedPitchId)?.logline;
      const pkg = coverPackage({ title: story.title, subtitle: logline || story.synopsis || undefined, spec, story });
      const res = await generate(job, engine, story, pkg, generationSize(2 / 3, 1536), job.n ?? 1, "cover");
      const versions: ImageVersion[] = [];
      for (const img of res.images) {
        versions.push(
          await saveImageVersion(story.id, "cover", img, {
            ...meta(pkg.prompt, pkg.refs.map((r) => r.file), res.model, res.costUsd / res.images.length),
            lettering: spec.title ? "model" : "none",
          }),
        );
      }
      await updateStory(story.id, (s) => {
        s.cover.candidates.push(...versions);
        if (job.autoApprove && versions[0]) s.cover.approvedId = versions[0].id;
        s.cover.status = s.cover.approvedId ? "approved" : "ready";
        s.cover.error = undefined;
        addLog(s, "studio", `Copertina: ${versions.length} ${versions.length === 1 ? "proposta" : "proposte"} ($${res.costUsd.toFixed(3)})`);
      });
      return res.costUsd;
    }
  }
}

/**
 * Guardaroba della versione attuale del personaggio: disegna il suo vestito di
 * base, se manca, e rimette in coda i vestiti "per tutte le versioni" disegnati
 * su versioni più vecchie. Tornando a una versione vecchia non si ridisegnano.
 */
export async function syncWardrobe(storyId: string, characterId: string, opts: { engine?: EngineId; quality?: Quality } = {}): Promise<string[]> {
  const cfg = getConfig();
  const engine = opts.engine ?? cfg.engine;
  const quality = opts.quality ?? cfg.defaultQuality;
  const { result: ids } = await updateStory(storyId, (s) => {
    const c = s.characters.find((x) => x.id === characterId);
    if (!c || !s.style) return [];
    const list = outfitsToDraw(c);
    for (const o of list) {
      o.image.status = "queued";
      o.image.queuedWith = { engine, quality, n: 1 };
    }
    if (list.length) addLog(s, "studio", `Guardaroba di ${c.name}: disegno ${list.map((o) => `«${o.name}»`).join(", ")}`);
    return list.map((o) => o.id);
  });
  for (const id of ids) enqueue({ storyId, kind: "outfit", targetId: `${characterId}/${id}`, engine, quality, n: 1 });
  return ids;
}

/**
 * Accoda i lavori rimasti in sospeso (server riavviato a metà produzione),
 * con gli stessi parametri salvati in `queuedWith` quando c'erano.
 */
export async function resumePending(): Promise<number> {
  let n = 0;
  const cfg = getConfig();
  const params = (w: QueuedWith | undefined, fallbackN?: number) => ({
    engine: (w?.engine ?? cfg.engine) as EngineId,
    quality: (w?.quality ?? cfg.defaultQuality) as Quality,
    model: w?.model,
    lettering: w?.lettering,
    n: w?.n ?? fallbackN,
    autoApprove: w?.autoApprove,
    keepIdentity: w?.keepIdentity,
  });
  const pending = (a: VisualAsset) => a.status === "queued" || a.status === "generating";
  for (const s of await listStories()) {
    const story = await loadStory(s.id).catch(() => undefined);
    if (!story) continue;
    for (const p of story.panels) {
      if (p.status === "queued" || p.status === "generating") {
        enqueue({ storyId: story.id, kind: "panel", targetId: p.id, ...params(p.queuedWith) });
        n++;
      }
    }
    for (const c of story.characters) {
      if (pending(c.sheet)) {
        enqueue({ storyId: story.id, kind: "character", targetId: c.id, ...params(c.sheet.queuedWith, 1) });
        n++;
      }
      for (const o of c.outfits.filter((o) => pending(o.image))) {
        enqueue({ storyId: story.id, kind: "outfit", targetId: `${c.id}/${o.id}`, ...params(o.image.queuedWith, 1) });
        n++;
      }
    }
    if (pending(story.cover)) {
      enqueue({ storyId: story.id, kind: "cover", targetId: "cover", ...params(story.cover.queuedWith, 1) });
      n++;
    }
    // il soggetto chiesto non è salvato: si riprende con quello automatico
    if (pending(story.styleSamples)) {
      enqueue({ storyId: story.id, kind: "style", targetId: "", ...params(story.styleSamples.queuedWith, 1) });
      n++;
    }
    if (pending(story.narrativeImage)) {
      enqueue({ storyId: story.id, kind: "narrative", targetId: "", ...params(story.narrativeImage.queuedWith, 1) });
      n++;
    }
    for (const l of story.locations) {
      if (l.image.status === "queued" || l.image.status === "generating") {
        enqueue({ storyId: story.id, kind: "location", targetId: l.id, ...params(l.image.queuedWith) });
        n++;
      }
      for (const v of l.views.filter((v) => pending(v.image))) {
        enqueue({ storyId: story.id, kind: "view", targetId: `${l.id}/${v.id}`, ...params(v.image.queuedWith, 1) });
        n++;
      }
    }
  }
  return n;
}

/** Attende che la coda di una storia si svuoti (usato dai test e da `wait` nei tool). */
export function waitForIdle(storyId: string, timeoutMs = 60_000): Promise<boolean> {
  return new Promise((resolve) => {
    const check = () => {
      const active = listJobs(storyId).some((j) => j.status === "queued" || j.status === "running");
      if (!active) {
        off();
        clearTimeout(t);
        resolve(true);
      }
    };
    const off = onQueueChange(check);
    const t = setTimeout(() => {
      off();
      resolve(false);
    }, timeoutMs);
    check();
  });
}
