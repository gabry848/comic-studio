import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { getConfig } from "./config.js";
import { stampMissingBasis } from "./deps.js";
import { Story, type Phase } from "./schemas.js";

/**
 * Archivio delle storie su disco: data/stories/<id>/bible.json + immagini.
 * Le scritture sono atomiche (file temporaneo + rename) e serializzate per
 * storia, così la coda di generazione e i tool non si pestano i piedi.
 */

export function newId(prefix: string): string {
  return `${prefix}_${randomBytes(4).toString("hex")}`;
}

export function slugify(text: string): string {
  return (
    text
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "storia"
  );
}

export function storyDir(storyId: string): string {
  if (!/^[a-z0-9-]+_[a-f0-9]{6}$/.test(storyId)) {
    throw new Error(`storyId non valido: ${storyId}`);
  }
  return path.join(getConfig().storiesDir, storyId);
}

export function storyFile(storyId: string, rel: string): string {
  const base = storyDir(storyId);
  const full = path.resolve(base, rel);
  if (!full.startsWith(base + path.sep)) throw new Error("Percorso fuori dalla cartella della storia");
  return full;
}

/** Scrittura atomica: file temporaneo + rename. */
export async function writeAtomic(file: string, data: string | Buffer): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${randomBytes(3).toString("hex")}.tmp`;
  await fs.writeFile(tmp, data);
  await fs.rename(tmp, file);
}

export async function writeStoryFile(storyId: string, rel: string, data: Buffer): Promise<string> {
  await writeAtomic(storyFile(storyId, rel), data);
  return rel;
}

export async function readStoryFile(storyId: string, rel: string): Promise<Buffer> {
  return fs.readFile(storyFile(storyId, rel));
}

const locks = new Map<string, Promise<unknown>>();

/** Esegue fn in modo esclusivo per la chiave indicata (id della storia, del progetto...). */
export async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((r) => (release = r));
  const chained = prev.then(() => current);
  locks.set(key, chained);
  await prev.catch(() => undefined);
  try {
    return await fn();
  } finally {
    release();
    if (locks.get(key) === chained) locks.delete(key);
  }
}

export async function loadStory(storyId: string): Promise<Story> {
  const file = path.join(storyDir(storyId), "bible.json");
  if (!existsSync(file)) throw new Error(`Storia non trovata: ${storyId}`);
  const raw = JSON.parse(await fs.readFile(file, "utf8"));
  return Story.parse(raw);
}

async function saveStoryUnlocked(story: Story): Promise<void> {
  story.updatedAt = new Date().toISOString();
  if (story.log.length > 400) story.log = story.log.slice(-400);
  const valid = Story.parse(story);
  await writeAtomic(path.join(storyDir(story.id), "bible.json"), JSON.stringify(valid, null, 2));
}

type SavedListener = (story: Story) => void;
const savedListeners = new Set<SavedListener>();

/** Avvisa dopo ogni salvataggio di una storia (fuori dal lock): la usa la Bibbia del progetto. */
export function onStorySaved(fn: SavedListener): () => void {
  savedListeners.add(fn);
  return () => savedListeners.delete(fn);
}

/** Legge, modifica e salva la storia in modo atomico. */
export async function updateStory<T>(
  storyId: string,
  fn: (story: Story) => T | Promise<T>,
): Promise<{ story: Story; result: T }> {
  const out = await withLock(storyId, async () => {
    const story = await loadStory(storyId);
    // le immagini senza impronta prendono quella di prima della modifica
    stampMissingBasis(story);
    const result = await fn(story);
    await saveStoryUnlocked(story);
    return { story, result };
  });
  for (const l of savedListeners) {
    try {
      l(out.story);
    } catch (e) {
      console.error("onStorySaved:", e);
    }
  }
  return out;
}

export async function createStory(input: {
  title?: string;
  request: string;
  preferences?: Story["preferences"];
  language?: string;
  projectId?: string;
}): Promise<Story> {
  const now = new Date().toISOString();
  const title = input.title?.trim() || "Nuova storia";
  const id = `${slugify(title)}_${randomBytes(3).toString("hex")}`;
  const story = Story.parse({
    id,
    title,
    request: input.request,
    language: input.language ?? "it",
    createdAt: now,
    updatedAt: now,
    phase: "pitching",
    preferences: input.preferences ?? {},
    projectId: input.projectId,
    log: [{ at: now, actor: "studio", msg: `Storia creata: ${input.request}` }],
  });
  await fs.mkdir(storyDir(id), { recursive: true });
  await withLock(id, () => saveStoryUnlocked(story));
  return story;
}

export async function listStories(): Promise<
  { id: string; title: string; phase: Phase; updatedAt: string; panels: number; pages: number; projectId?: string }[]
> {
  const dir = getConfig().storiesDir;
  if (!existsSync(dir)) return [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const out = [];
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    try {
      const s = await loadStory(e.name);
      if (s.kind === "bible") continue;
      out.push({
        id: s.id,
        title: s.title,
        phase: s.phase,
        updatedAt: s.updatedAt,
        panels: s.panels.length,
        pages: s.pages.length,
        projectId: s.projectId,
      });
    } catch {
      // cartella non valida: la saltiamo
    }
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function addLog(story: Story, actor: string, msg: string): void {
  story.log.push({ at: new Date().toISOString(), actor, msg });
}
