import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { getConfig } from "../config.js";
import { cancelStoryJobs, listJobs } from "../jobs.js";
import { loadStory, newId, storyDir, withLock, writeAtomic } from "../store.js";
import { loadProject, projectFile, projectStories, updateProject } from "./projects.js";

/**
 * Cestino: eliminare una storia o un progetto non cancella niente, sposta le
 * cartelle in <dataDir>/trash/<voce>/ con un manifest. Dal cestino si ripristina
 * tutto com'era; per svuotarlo si cancellano a mano le cartelle.
 */

export interface TrashEntry {
  id: string;
  kind: "story" | "project";
  /** id della storia o del progetto */
  itemId: string;
  name: string;
  deletedAt: string;
  /** progetto della storia, o progetto eliminato */
  projectId?: string;
  /** storie spostate insieme (progetto) o la storia stessa */
  storyIds: string[];
  /** Bibbia del progetto (storia nascosta con cast, ambienti e stili comuni), spostata insieme */
  bibleId?: string;
  /** posizione della storia nel progetto, per rimetterla al suo posto */
  position?: number;
}

const trashRoot = () => path.join(getConfig().dataDir, "trash");
const projectAssets = (projectId: string) => projectFile(projectId).replace(/\.json$/, "");

async function move(from: string, to: string): Promise<void> {
  await fs.mkdir(path.dirname(to), { recursive: true });
  try {
    await fs.rename(from, to);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EXDEV") throw e;
    await fs.cp(from, to, { recursive: true });
    await fs.rm(from, { recursive: true, force: true });
  }
}

/** Ferma la coda della storia; con una generazione in corso meglio aspettare, o la riscriverebbe fuori dal cestino. */
async function quiet(storyId: string): Promise<void> {
  await cancelStoryJobs(storyId);
  if (listJobs(storyId).some((j) => j.status === "running")) {
    throw new Error(`La storia ${storyId} ha una generazione in corso: aspetta che finisca (o fermala) e riprova.`);
  }
}

async function writeEntry(entry: TrashEntry): Promise<void> {
  await writeAtomic(path.join(trashRoot(), entry.id, "manifest.json"), JSON.stringify(entry, null, 2));
}

/** Sposta una storia nel cestino e la toglie dal suo progetto. */
export async function trashStory(storyId: string): Promise<TrashEntry> {
  return withLock(storyId, async () => {
    const story = await loadStory(storyId);
    await quiet(storyId);
    let position: number | undefined;
    if (story.projectId && existsSync(projectFile(story.projectId))) {
      await updateProject(story.projectId, (p) => {
        const i = p.storyIds.indexOf(storyId);
        if (i >= 0) position = i;
        p.storyIds = p.storyIds.filter((id) => id !== storyId);
      });
    }
    const entry: TrashEntry = {
      id: newId("trash"),
      kind: "story",
      itemId: storyId,
      name: story.title,
      deletedAt: new Date().toISOString(),
      projectId: story.projectId,
      storyIds: [storyId],
      position,
    };
    await move(storyDir(storyId), path.join(trashRoot(), entry.id, "stories", storyId));
    await writeEntry(entry);
    return entry;
  });
}

/** Sposta nel cestino un progetto con tutte le sue storie. */
export async function trashProject(projectId: string): Promise<TrashEntry> {
  return withLock(`project:${projectId}`, async () => {
    const project = await loadProject(projectId);
    const stories = await projectStories(projectId);
    // la Bibbia è una storia nascosta: projectStories non la elenca
    const bibleId = project.bibleId && existsSync(storyDir(project.bibleId)) ? project.bibleId : undefined;
    const moved = [...stories.map((s) => s.id), ...(bibleId ? [bibleId] : [])];
    for (const id of moved) await quiet(id);
    const entry: TrashEntry = {
      id: newId("trash"),
      kind: "project",
      itemId: projectId,
      name: project.name,
      deletedAt: new Date().toISOString(),
      projectId,
      storyIds: stories.map((s) => s.id),
      bibleId,
    };
    const dir = path.join(trashRoot(), entry.id);
    for (const id of moved) await withLock(id, () => move(storyDir(id), path.join(dir, "stories", id)));
    await move(projectFile(projectId), path.join(dir, "projects", `${projectId}.json`));
    if (existsSync(projectAssets(projectId))) await move(projectAssets(projectId), path.join(dir, "projects", projectId));
    await writeEntry(entry);
    return entry;
  });
}

/** Voci del cestino, dalla più recente. */
export async function listTrash(): Promise<TrashEntry[]> {
  if (!existsSync(trashRoot())) return [];
  const out: TrashEntry[] = [];
  for (const d of await fs.readdir(trashRoot())) {
    try {
      out.push(JSON.parse(await fs.readFile(path.join(trashRoot(), d, "manifest.json"), "utf8")) as TrashEntry);
    } catch {
      // cartella senza manifest: non è una voce del cestino
    }
  }
  return out.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
}

/** Rimette al suo posto una voce del cestino; non sovrascrive niente di esistente. */
export async function restoreTrash(entryId: string): Promise<TrashEntry> {
  if (!/^trash_[a-z0-9]+$/i.test(entryId)) throw new Error(`Voce del cestino non valida: ${entryId}`);
  const dir = path.join(trashRoot(), entryId);
  const entry = (await listTrash()).find((e) => e.id === entryId);
  if (!entry) throw new Error(`Voce del cestino non trovata: ${entryId}`);
  // voci vecchie senza bibleId: la Bibbia era rimasta al suo posto
  const storyIds = [...entry.storyIds, ...(entry.bibleId ? [entry.bibleId] : [])];
  const clash = storyIds.find((id) => existsSync(storyDir(id)));
  if (clash) throw new Error(`Esiste già una storia con id ${clash}: non la sovrascrivo`);
  if (entry.kind === "project" && existsSync(projectFile(entry.itemId))) throw new Error(`Esiste già un progetto con id ${entry.itemId}`);
  if (entry.kind === "story" && entry.projectId && !existsSync(projectFile(entry.projectId))) {
    throw new Error("Il progetto di questa storia non c'è più (forse è nel cestino): ripristina prima il progetto");
  }

  if (entry.kind === "project") {
    await move(path.join(dir, "projects", `${entry.itemId}.json`), projectFile(entry.itemId));
    const assets = path.join(dir, "projects", entry.itemId);
    if (existsSync(assets)) await move(assets, projectAssets(entry.itemId));
  }
  for (const id of storyIds) await move(path.join(dir, "stories", id), storyDir(id));
  if (entry.kind === "story" && entry.projectId) {
    await updateProject(entry.projectId, (p) => {
      if (p.storyIds.includes(entry.itemId)) return;
      p.storyIds.splice(Math.min(entry.position ?? p.storyIds.length, p.storyIds.length), 0, entry.itemId);
    });
  }
  await fs.rm(dir, { recursive: true, force: true });
  return entry;
}
