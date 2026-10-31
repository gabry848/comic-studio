import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { PROJECT_ROOT } from "../config.js";
import { Story } from "../schemas.js";
import { storyDir } from "../store.js";
import { attachStory, createProject, loadProject } from "./projects.js";

/**
 * Importa nella web app le storie create con il server MCP. Le cartelle vengono
 * copiate (mai spostate): i dati dell'MCP restano intatti.
 */

/** Cartella delle storie del server MCP (quella di default del progetto). */
export function mcpStoriesDir(): string {
  return path.join(PROJECT_ROOT, "data", "stories");
}

export async function listImportable(sourceDir = mcpStoriesDir()) {
  if (!existsSync(sourceDir)) return [];
  const out: { id: string; title: string; phase: string; updatedAt: string; panels: number; alreadyImported: boolean }[] = [];
  for (const e of await fs.readdir(sourceDir, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    try {
      const raw = JSON.parse(await fs.readFile(path.join(sourceDir, e.name, "bible.json"), "utf8"));
      const s = Story.parse(raw);
      out.push({ id: s.id, title: s.title, phase: s.phase, updatedAt: s.updatedAt, panels: s.panels.length, alreadyImported: existsSync(storyDir(s.id)) });
    } catch {
      // non è una storia valida
    }
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/**
 * Copia le storie scelte (senza la cache delle anteprime) e le assegna a un progetto:
 * quello indicato, oppure, senza projectId, un progetto nuovo per ogni storia, con
 * il titolo della storia. `projects` dice in quale progetto è finita ogni storia.
 */
export async function importStories(
  storyIds: string[],
  projectId?: string,
  sourceDir = mcpStoriesDir(),
): Promise<{ imported: string[]; skipped: string[]; projects: Record<string, string> }> {
  if (projectId) await loadProject(projectId);
  const imported: string[] = [];
  const skipped: string[] = [];
  const projects: Record<string, string> = {};
  for (const id of storyIds) {
    const src = path.join(sourceDir, id);
    const dest = storyDir(id);
    if (!existsSync(path.join(src, "bible.json")) || path.resolve(src) === path.resolve(dest) || existsSync(dest)) {
      skipped.push(id);
      continue;
    }
    let story: Story;
    try {
      story = Story.parse(JSON.parse(await fs.readFile(path.join(src, "bible.json"), "utf8")));
    } catch {
      skipped.push(id);
      continue;
    }
    await fs.cp(src, dest, { recursive: true, filter: (f) => !f.startsWith(path.join(src, "cache")) });
    const target = projectId ?? (await createProject({ name: story.title, brief: story.request })).id;
    await attachStory(target, id);
    imported.push(id);
    projects[id] = target;
  }
  return { imported, skipped, projects };
}
