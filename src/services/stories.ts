import fs from "node:fs/promises";
import path from "node:path";
import { budgetStatus } from "../budget.js";
import { getConfig } from "../config.js";
import { ENGINE_IDS, getEngine } from "../engines/index.js";
import type { Phase, Pitch, PitchInput, PitchPatch, PitchReviewInput, Story } from "../schemas.js";
import { addLog, listStories, newId, updateStory } from "../store.js";

/**
 * Storia, soggetti e ruoli: la logica condivisa dal server MCP e dalla web app.
 * Le funzioni lanciano Error con messaggi leggibili dal modello.
 */

export const ROLES = [
  "director",
  "pitch-writer",
  "pitch-critic",
  "screenwriter",
  "dialogue-editor",
  "continuity",
  "page-director",
  "character-designer",
  "panel-qa",
] as const;
export type Role = (typeof ROLES)[number];

export async function studioStatus(checkEngines = true) {
  const cfg = getConfig();
  const engines: Record<string, unknown> = {};
  if (checkEngines) {
    for (const id of ENGINE_IDS) {
      const e = getEngine(id);
      engines[id] = { ...(await e.health()), supportsRefs: e.supportsRefs, default: id === cfg.engine };
    }
  }
  return {
    defaultEngine: cfg.engine,
    models: { panels: cfg.openai.model, pageSheets: cfg.openai.pageModel },
    defaultQuality: cfg.defaultQuality,
    engines,
    budget: await budgetStatus(),
    dataDir: cfg.dataDir,
    stories: (await listStories()).slice(0, 15),
  };
}

/** Istruzioni operative di un ruolo, dalle skill in skills/<ruolo>/SKILL.md (senza frontmatter). */
/** Guide di mestiere condivise dai ruoli (skills/guides/*.md): dialogo, recitazione, continuità, vignetta, azione. */
export const GUIDES = ["dialogo", "recitazione", "continuita", "vignetta", "azione"] as const;
export type Guide = (typeof GUIDES)[number];

export async function readGuide(name: Guide): Promise<string> {
  return fs.readFile(path.join(getConfig().skillsDir, "guides", `${name}.md`), "utf8");
}

/**
 * Istruzioni di un ruolo: il suo SKILL.md senza frontmatter, seguito dalle guide
 * elencate nel frontmatter (riga `guides: dialogo, recitazione`).
 */
export async function readRoleBrief(role: Role): Promise<string> {
  const dirName = role === "director" ? "comic-director" : role;
  const file = path.join(getConfig().skillsDir, dirName, "SKILL.md");
  const text = await fs.readFile(file, "utf8");
  const front = /^---([\s\S]*?)---\s*/.exec(text);
  const wanted = (/^guides:\s*(.+)$/m.exec(front?.[1] ?? "")?.[1] ?? "")
    .split(",")
    .map((g) => g.trim())
    .filter((g): g is Guide => (GUIDES as readonly string[]).includes(g));
  const guides = await Promise.all(wanted.map(async (g) => `\n\n---\n\n${await readGuide(g)}`));
  return text.slice(front?.[0].length ?? 0) + guides.join("");
}

export interface StoryPatch {
  title?: string;
  phase?: Phase;
  preferences?: Partial<Story["preferences"]>;
  synopsis?: string;
  style?: Story["style"];
  readingDirection?: Story["readingDirection"];
  note?: string;
  actor?: string;
}

export async function patchStory(storyId: string, { actor = "director", note, preferences, ...patch }: StoryPatch): Promise<Story> {
  const { story } = await updateStory(storyId, (s) => {
    if (patch.title) s.title = patch.title;
    if (patch.phase) s.phase = patch.phase;
    if (patch.synopsis !== undefined) s.synopsis = patch.synopsis;
    if (patch.style) s.style = patch.style;
    if (patch.readingDirection) s.readingDirection = patch.readingDirection;
    if (preferences) s.preferences = { ...s.preferences, ...preferences };
    const changed = Object.keys(patch).filter((k) => (patch as Record<string, unknown>)[k] !== undefined);
    addLog(s, actor, note ?? `Aggiornati: ${changed.concat(preferences ? ["preferences"] : []).join(", ")}`);
  });
  return story;
}

export async function addPitches(storyId: string, pitches: PitchInput[]): Promise<string[]> {
  const ids: string[] = [];
  await updateStory(storyId, (s) => {
    for (const p of pitches) {
      const id = newId("pitch");
      ids.push(id);
      s.pitches.push({ ...p, id });
    }
    addLog(s, pitches[0]?.author || "pitch-writer", `${pitches.length} pitch aggiunti`);
  });
  return ids;
}

/** Salva le valutazioni del critico; restituisce gli id dei pitch non trovati. */
export async function reviewPitches(storyId: string, reviews: PitchReviewInput[]): Promise<{ missing: string[] }> {
  const missing: string[] = [];
  await updateStory(storyId, (s) => {
    for (const r of reviews) {
      const p = s.pitches.find((p) => p.id === r.pitchId);
      if (!p) {
        missing.push(r.pitchId);
        continue;
      }
      const { pitchId: _ignored, ...review } = r;
      p.review = review;
    }
    addLog(s, "pitch-critic", `Valutati ${reviews.length - missing.length} pitch`);
  });
  return { missing };
}

/** Modifica un pitch già salvato: solo i campi passati, gli altri restano. */
export async function updatePitch(storyId: string, pitchId: string, patch: PitchPatch, actor = "user"): Promise<Pitch> {
  const { story } = await updateStory(storyId, (s) => {
    const p = s.pitches.find((p) => p.id === pitchId);
    if (!p) throw new Error(`Pitch ${pitchId} non trovato`);
    Object.assign(p, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)));
    addLog(s, actor, `Modificato il pitch «${p.title}»: ${Object.keys(patch).join(", ")}`);
  });
  return story.pitches.find((p) => p.id === pitchId)!;
}

export async function selectPitch(storyId: string, pitchId: string, notes?: string): Promise<Pitch> {
  const { story } = await updateStory(storyId, (s) => {
    const p = s.pitches.find((p) => p.id === pitchId);
    if (!p) throw new Error(`Pitch ${pitchId} non trovato`);
    s.selectedPitchId = pitchId;
    if (s.title === "Nuova storia") s.title = p.title;
    s.phase = "scripting";
    addLog(s, "user", `Scelto il pitch «${p.title}»${notes ? `. Note: ${notes}` : ""}`);
  });
  return story.pitches.find((p) => p.id === pitchId)!;
}
