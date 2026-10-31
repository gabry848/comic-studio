import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { getConfig, type EngineId, type Quality } from "../config.js";
import { getEngine } from "../engines/index.js";
import { refFromBuffer } from "../images.js";
import { enqueue } from "../jobs.js";
import { generationSize } from "../layout.js";
import { coverPackage } from "../prompts.js";
import type { CoverSpec, ImageVersion, VisualAsset } from "../schemas.js";
import { addLog, loadStory, newId, readStoryFile, storyFile, updateStory, writeAtomic, writeStoryFile } from "../store.js";
import { loadProject, projectFile, updateProject } from "./projects.js";

/**
 * Copertine di storie e progetti. Quella della storia passa dalla coda di
 * generazione (job "cover"); quella del progetto non ha una storia a cui
 * appartenere, quindi gira qui in background e vive in projects/<id>/cover.
 */

export interface CoverRequest {
  brief?: string;
  /** Copertina del progetto: storia da cui prendere stile, personaggi e luoghi. */
  storyId?: string;
  characterIds?: string[];
  locationIds?: string[];
  /** Immagini dell'utente (es. allegati della chat) da usare come riferimento. */
  images?: { data: Buffer; name: string }[];
  title?: boolean;
  n?: number;
  autoApprove?: boolean;
  engine?: EngineId;
  quality?: Quality;
}

async function toPng(data: Buffer): Promise<{ png: Buffer; width: number; height: number }> {
  const png = await sharp(data).png().toBuffer();
  const info = await sharp(png).metadata();
  return { png, width: info.width ?? 0, height: info.height ?? 0 };
}

function uploadVersion(file: string, width: number, height: number, name: string): ImageVersion {
  return { id: newId("img"), file, width, height, engine: "upload", model: name, quality: "-", costUsd: 0, prompt: "", refs: [], createdAt: new Date().toISOString() };
}

function specOf(req: CoverRequest, refFiles: string[]): CoverSpec {
  return {
    brief: req.brief ?? "",
    storyId: req.storyId,
    characterIds: req.characterIds ?? [],
    locationIds: req.locationIds ?? [],
    refFiles,
    title: req.title ?? true,
  };
}

function approve(asset: VisualAsset, imageId: string): void {
  if (!asset.candidates.some((c) => c.id === imageId)) throw new Error(`Copertina ${imageId} non trovata`);
  asset.approvedId = imageId;
  asset.status = "approved";
}

// --- storia

/** Mette in coda la copertina della storia. Risponde subito. */
export async function generateStoryCover(storyId: string, req: CoverRequest = {}) {
  const cfg = getConfig();
  const engine = req.engine ?? cfg.engine;
  const quality = req.quality ?? cfg.defaultQuality;
  const n = req.n ?? 1;
  const refFiles: string[] = [];
  for (const img of req.images ?? []) {
    const { png } = await toPng(img.data);
    refFiles.push(await writeStoryFile(storyId, `cover/refs/${newId("ref")}.png`, png));
  }
  await updateStory(storyId, (s) => {
    for (const id of req.characterIds ?? []) if (!s.characters.some((c) => c.id === id)) throw new Error(`Personaggio ${id} non trovato`);
    for (const id of req.locationIds ?? []) if (!s.locations.some((l) => l.id === id)) throw new Error(`Luogo ${id} non trovato`);
    s.coverSpec = specOf({ ...req, storyId: undefined }, refFiles);
    s.cover.status = "queued";
    s.cover.queuedWith = { engine, quality, n, autoApprove: req.autoApprove ?? true };
    addLog(s, "director", `Copertina in coda${refFiles.length ? ` con ${refFiles.length} immagini dell'utente` : ""}`);
  });
  enqueue({ storyId, kind: "cover", targetId: "cover", engine, quality, n, autoApprove: req.autoApprove ?? true });
  return { engine, quality, n };
}

export async function approveStoryCover(storyId: string, imageId: string): Promise<void> {
  await updateStory(storyId, (s) => approve(s.cover, imageId));
}

/** Usa un'immagine dell'utente così com'è come copertina della storia. */
export async function setStoryCoverImage(storyId: string, data: Buffer, name: string): Promise<ImageVersion> {
  const { png, width, height } = await toPng(data);
  const v = uploadVersion(`cover/${newId("up")}.png`, width, height, name);
  await writeStoryFile(storyId, v.file, png);
  await updateStory(storyId, (s) => {
    s.cover.candidates.push(v);
    approve(s.cover, v.id);
    addLog(s, "user", `Copertina caricata: ${name}`);
  });
  return v;
}

// --- progetto

/** File del progetto (copertina e riferimenti), relativo a projects/<id>/. */
export function projectAssetFile(projectId: string, rel: string): string {
  const base = projectFile(projectId).replace(/\.json$/, "");
  const full = path.resolve(base, rel);
  if (!full.startsWith(base + path.sep)) throw new Error("Percorso fuori dalla cartella del progetto");
  return full;
}

const running = new Set<string>();

/** Mette in coda la copertina del progetto e la disegna in background. Risponde subito. */
export async function generateProjectCover(projectId: string, req: CoverRequest = {}, onDone?: () => void) {
  const cfg = getConfig();
  const engine = req.engine ?? cfg.engine;
  const quality = req.quality ?? cfg.defaultQuality;
  const n = req.n ?? 1;
  if (running.has(projectId)) throw new Error("La copertina del progetto è già in disegno: aspetta che finisca");
  if (req.storyId) {
    const s = await loadStory(req.storyId);
    if (s.projectId !== projectId) throw new Error(`La storia ${req.storyId} non è di questo progetto`);
    for (const id of req.characterIds ?? []) if (!s.characters.some((c) => c.id === id)) throw new Error(`Personaggio ${id} non trovato nella storia ${s.id}`);
    for (const id of req.locationIds ?? []) if (!s.locations.some((l) => l.id === id)) throw new Error(`Luogo ${id} non trovato nella storia ${s.id}`);
  } else if (req.characterIds?.length || req.locationIds?.length) {
    throw new Error("Per mettere personaggi o luoghi nella copertina del progetto indica la storia da cui prenderli (storyId)");
  }
  const refFiles: string[] = [];
  for (const img of req.images ?? []) {
    const rel = `cover/refs/${newId("ref")}.png`;
    await writeAtomic(projectAssetFile(projectId, rel), (await toPng(img.data)).png);
    refFiles.push(rel);
  }
  await updateProject(projectId, (p) => {
    p.coverSpec = specOf(req, refFiles);
    p.cover.status = "queued";
    p.cover.error = undefined;
    p.cover.queuedWith = { engine, quality, n, autoApprove: req.autoApprove ?? true };
  });
  startProjectCover(projectId, onDone);
  return { engine, quality, n };
}

function startProjectCover(projectId: string, onDone?: () => void): void {
  running.add(projectId);
  void drawProjectCover(projectId)
    .catch(async (e: Error) => {
      await updateProject(projectId, (p) => {
        p.cover.status = "failed";
        p.cover.error = e.message;
      }).catch(() => undefined);
    })
    .finally(() => {
      running.delete(projectId);
      onDone?.();
    });
}

async function drawProjectCover(projectId: string): Promise<void> {
  const { project } = await updateProject(projectId, (p) => {
    p.cover.status = "generating";
  });
  const spec = project.coverSpec ?? specOf({}, []);
  const w = project.cover.queuedWith;
  const cfg = getConfig();
  const engine = getEngine((w?.engine ?? cfg.engine) as EngineId);
  const story = spec.storyId ? await loadStory(spec.storyId).catch(() => undefined) : undefined;
  const pkg = coverPackage({ title: project.name, subtitle: project.brief || undefined, spec, story });
  const refs = engine.supportsRefs
    ? await Promise.all(
        pkg.refs.map(async (r) =>
          refFromBuffer(r.from === "story" && story ? await readStoryFile(story.id, r.file) : await fs.readFile(projectAssetFile(projectId, r.file)), r.label),
        ),
      )
    : [];
  const size = generationSize(2 / 3, 1536);
  const quality = (w?.quality ?? cfg.defaultQuality) as Quality;
  const res = await engine.generate({ prompt: pkg.prompt, ...size, quality, refs, n: w?.n ?? 1, model: w?.model, purpose: "cover", meta: { target: `project-cover:${projectId}` } });
  const versions: ImageVersion[] = [];
  for (const img of res.images) {
    const { png, width, height } = await toPng(img);
    const id = newId("img");
    const file = `cover/${id}.png`;
    await writeAtomic(projectAssetFile(projectId, file), png);
    versions.push({
      id,
      file,
      width,
      height,
      engine: res.engine,
      model: res.model,
      quality,
      costUsd: res.costUsd / res.images.length,
      prompt: pkg.prompt,
      refs: pkg.refs.map((r) => r.file),
      lettering: spec.title ? "model" : "none",
      createdAt: new Date().toISOString(),
    });
  }
  await updateProject(projectId, (p) => {
    p.cover.candidates.push(...versions);
    if (w?.autoApprove && versions[0]) p.cover.approvedId = versions[0].id;
    p.cover.status = p.cover.approvedId ? "approved" : "ready";
    p.cover.error = undefined;
  });
}

export async function approveProjectCover(projectId: string, imageId: string): Promise<void> {
  await updateProject(projectId, (p) => approve(p.cover, imageId));
}

/** Usa un'immagine dell'utente così com'è come copertina del progetto. */
export async function setProjectCoverImage(projectId: string, data: Buffer, name: string): Promise<ImageVersion> {
  const { png, width, height } = await toPng(data);
  const v = uploadVersion(`cover/${newId("up")}.png`, width, height, name);
  await writeAtomic(projectAssetFile(projectId, v.file), png);
  await updateProject(projectId, (p) => {
    p.cover.candidates.push(v);
    approve(p.cover, v.id);
  });
  return v;
}

/** Copertine di progetto rimaste a metà (server riavviato): le ridisegna con gli stessi parametri. */
export async function resumeProjectCovers(projectIds: string[], onDone?: (projectId: string) => void): Promise<number> {
  let n = 0;
  for (const id of projectIds) {
    const p = await loadProject(id).catch(() => undefined);
    if (!p || (p.cover.status !== "queued" && p.cover.status !== "generating") || running.has(id)) continue;
    startProjectCover(id, () => onDone?.(id));
    n++;
  }
  return n;
}

/** Immagine di copertina per il modello (QA): file assoluto della storia o del progetto. */
export async function coverFile(target: { storyId?: string; projectId?: string }, imageId?: string): Promise<{ file: string; label: string }> {
  const asset = target.projectId ? (await loadProject(target.projectId)).cover : (await loadStory(target.storyId!)).cover;
  const v = imageId ? asset.candidates.find((c) => c.id === imageId) : (asset.candidates.find((c) => c.id === asset.approvedId) ?? asset.candidates.at(-1));
  if (!v) throw new Error("Nessuna copertina disponibile (ancora da generare?)");
  const file = target.projectId ? projectAssetFile(target.projectId, v.file) : storyFile(target.storyId!, v.file);
  return { file, label: `Copertina ${target.projectId ? "del progetto" : "della storia"} (${v.id}${v.id === asset.approvedId ? ", scelta" : ""}${v.lettering === "model" ? ", titolo disegnato" : ""})` };
}

/** La copertina ridotta, da mostrare al modello. */
export async function coverForModel(target: { storyId?: string; projectId?: string }, imageId?: string, maxSide = 1024) {
  const { file, label } = await coverFile(target, imageId);
  const buf = await sharp(file).resize({ width: maxSide, height: maxSide, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
  return { label, image: { data: buf.toString("base64"), mimeType: "image/jpeg" } };
}
