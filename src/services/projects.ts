import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { getConfig } from "../config.js";
import { CoverSpec, EngineEnum, QualityEnum, VisualAsset, type Story } from "../schemas.js";
import { setupProjectStory } from "./bible.js";
import { addLog, createStory, listStories, slugify, updateStory, withLock, writeAtomic } from "../store.js";

/**
 * Progetti della web app: contenitori di storie. Un file per progetto in
 * <dataDir>/projects/<id>.json; le storie restano in stories/ con projectId.
 */

export const Project = z.object({
  id: z.string(),
  name: z.string(),
  brief: z.string().default("").describe("Cosa si vuole fare, scritto alla creazione"),
  createdAt: z.string(),
  updatedAt: z.string(),
  storyIds: z.array(z.string()).default([]).describe("Ordine delle storie"),
  bibleId: z.string().optional().describe("Storia nascosta con la Bibbia del progetto: cast, ambienti e stili comuni"),
  archived: z.boolean().default(false),
  defaults: z
    .object({
      chatModel: z.string().optional().describe("provider/modello, es. anthropic/claude-sonnet-5-5"),
      effort: z.string().optional(),
      imageEngine: EngineEnum.optional(),
      quality: QualityEnum.optional(),
      autonomous: z.boolean().optional().describe("Modalità di default della chat generale"),
    })
    .default({}),
  cover: VisualAsset.default({ status: "none", candidates: [] }).describe("Copertina del progetto (file in projects/<id>/)"),
  coverSpec: CoverSpec.optional(),
});
export type Project = z.infer<typeof Project>;

const PROJECT_ID = /^[a-z0-9-]+_[a-f0-9]{6}$/;

export function projectFile(projectId: string): string {
  if (!PROJECT_ID.test(projectId)) throw new Error(`projectId non valido: ${projectId}`);
  return path.join(getConfig().dataDir, "projects", `${projectId}.json`);
}

export async function loadProject(projectId: string): Promise<Project> {
  const file = projectFile(projectId);
  if (!existsSync(file)) throw new Error(`Progetto non trovato: ${projectId}`);
  return Project.parse(JSON.parse(await fs.readFile(file, "utf8")));
}

async function saveProject(p: Project): Promise<void> {
  p.updatedAt = new Date().toISOString();
  await writeAtomic(projectFile(p.id), JSON.stringify(Project.parse(p), null, 2));
}

export async function updateProject<T>(projectId: string, fn: (p: Project) => T | Promise<T>): Promise<{ project: Project; result: T }> {
  return withLock(`project:${projectId}`, async () => {
    const project = await loadProject(projectId);
    const result = await fn(project);
    await saveProject(project);
    return { project, result };
  });
}

export async function createProject(input: { name: string; brief?: string }): Promise<Project> {
  const now = new Date().toISOString();
  const name = input.name.trim() || "Nuovo progetto";
  const project = Project.parse({
    id: `${slugify(name)}_${randomBytes(3).toString("hex")}`,
    name,
    brief: input.brief ?? "",
    createdAt: now,
    updatedAt: now,
  });
  await withLock(`project:${project.id}`, () => saveProject(project));
  return project;
}

export async function listProjects(): Promise<(Pick<Project, "id" | "name" | "brief" | "updatedAt" | "archived" | "cover"> & { stories: number })[]> {
  const dir = path.join(getConfig().dataDir, "projects");
  if (!existsSync(dir)) return [];
  const out = [];
  for (const f of await fs.readdir(dir)) {
    if (!f.endsWith(".json")) continue;
    try {
      const p = await loadProject(f.slice(0, -5));
      out.push({ id: p.id, name: p.name, brief: p.brief, updatedAt: p.updatedAt, archived: p.archived, cover: p.cover, stories: p.storyIds.length });
    } catch {
      // file non valido: lo saltiamo
    }
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Storie del progetto, nell'ordine scelto; quelle con projectId ma non in elenco finiscono in coda. */
export async function projectStories(projectId: string) {
  const project = await loadProject(projectId);
  const all = (await listStories()).filter((s) => s.projectId === projectId);
  const rank = (id: string) => {
    const i = project.storyIds.indexOf(id);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  return all.sort((a, b) => rank(a.id) - rank(b.id));
}

export async function createProjectStory(
  projectId: string,
  input: { request: string; title?: string; language?: string; preferences?: Story["preferences"] },
): Promise<Story> {
  await loadProject(projectId);
  const created = await createStory({ ...input, projectId });
  await updateProject(projectId, (p) => {
    p.storyIds.push(created.id);
  });
  return setupProjectStory(created.id);
}

/** Sposta una storia esistente (anche importata) nel progetto indicato. */
export async function attachStory(projectId: string, storyId: string): Promise<void> {
  await loadProject(projectId);
  const { result: previous } = await updateStory(storyId, (s) => {
    const prev = s.projectId;
    s.projectId = projectId;
    addLog(s, "user", `Storia assegnata al progetto ${projectId}`);
    return prev;
  });
  if (previous && previous !== projectId && existsSync(projectFile(previous))) {
    await updateProject(previous, (p) => {
      p.storyIds = p.storyIds.filter((id) => id !== storyId);
    });
  }
  await updateProject(projectId, (p) => {
    if (!p.storyIds.includes(storyId)) p.storyIds.push(storyId);
  });
}
