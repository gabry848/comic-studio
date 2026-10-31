import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { PROJECT_ROOT } from "../config.js";
import { Story } from "../schemas.js";
import { storyDir } from "../store.js";
import { attachStory } from "./projects.js";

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

/** Copia le storie scelte (senza la cache delle anteprime) e le assegna al progetto. */
export async function importStories(storyIds: string[], projectId: string, sourceDir = mcpStoriesDir()): Promise<{ imported: string[]; skipped: string[] }> {
  const imported: string[] = [];
  const skipped: string[] = [];
  for (const id of storyIds) {
    const src = path.join(sourceDir, id);
    const dest = storyDir(id);
    if (!existsSync(path.join(src, "bible.json")) || path.resolve(src) === path.resolve(dest) || existsSync(dest)) {
      skipped.push(id);
      continue;
    }
    await fs.cp(src, dest, { recursive: true, filter: (f) => !f.startsWith(path.join(src, "cache")) });
    await attachStory(projectId, id);
    imported.push(id);
  }
  return { imported, skipped };
}
