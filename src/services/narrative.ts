import { getConfig, type EngineId, type Quality } from "../config.js";
import { enqueue } from "../jobs.js";
import { NarrativeStyle, type Story, type StyleTest } from "../schemas.js";
import { addLog, loadStory, newId, updateStory } from "../store.js";
import { clearProjectNarrative } from "./bible.js";

/**
 * Stile narrativo: come viene raccontata la storia. I testi di prova li scrive
 * l'agent con il modello di chat; qui si salvano stile, prove e analisi.
 */

/** dropImage: lo stile riparte da capo (uno stile proposto), l'immagine disegnata per quello di prima non lo rappresenta più. */
export async function setNarrativeStyle(storyId: string, patch: Partial<NarrativeStyle>, actor = "director", { dropImage = false } = {}): Promise<NarrativeStyle> {
  const { story } = await updateStory(storyId, (s) => {
    const defined = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    if (dropImage) s.narrativeImage = { status: "none", candidates: [] };
    s.narrativeStyle = NarrativeStyle.parse({ ...(s.narrativeStyle ?? {}), ...defined });
    addLog(s, actor, `Stile narrativo aggiornato: ${Object.keys(defined).join(", ")}`);
  });
  return story.narrativeStyle!;
}

/**
 * Toglie lo stile narrativo, per sceglierne un altro. Dalla Bibbia lo toglie a
 * tutto il progetto; da una storia che seguiva il progetto la rende con uno
 * stile suo (il progetto non cambia). Le prove restano. Ritorna le storie cambiate.
 */
export async function clearNarrativeStyle(storyId: string): Promise<string[]> {
  const story = await loadStory(storyId);
  if (story.kind === "bible" && story.projectId) return clearProjectNarrative(story.projectId, storyId);
  await updateStory(storyId, (s) => {
    s.narrativeStyle = undefined;
    s.narrativeImage = { status: "none", candidates: [] };
    s.templateRefs.narrative = undefined;
    if (s.projectLinks.enabled && s.projectLinks.narrative) {
      s.projectLinks.narrative = false;
      delete s.projectLinks.synced.narrative;
    }
    addLog(s, "user", "Stile narrativo tolto");
  });
  return [storyId];
}

/** Mette in coda l'immagine che rappresenta lo stile narrativo: una scena (subject) che ne trasmette tono e atmosfera. */
export async function generateNarrativeImage(storyId: string, { subject = "", engine, quality }: { subject?: string; engine?: EngineId; quality?: Quality } = {}) {
  const eng = engine ?? getConfig().engine;
  // come le card degli stili proposti: qualità media, non quella delle prove
  const q = quality ?? "medium";
  await updateStory(storyId, (s) => {
    if (!s.narrativeStyle) throw new Error("Prima definisci lo stile narrativo");
    s.narrativeImage.status = "queued";
    s.narrativeImage.queuedWith = { engine: eng, quality: q, n: 1 };
    addLog(s, "director", "Immagine dello stile narrativo in coda");
  });
  enqueue({ storyId, kind: "narrative", targetId: subject, engine: eng, quality: q, n: 1 });
  return { engine: eng, quality: q };
}

export async function addStyleTest(storyId: string, input: { prompt: string; output: string; styleId?: string; analysis?: string; model?: string }): Promise<StyleTest> {
  const test: StyleTest = { id: newId("st"), analysis: "", model: "", ...input, createdAt: new Date().toISOString() };
  await updateStory(storyId, (s) => {
    // senza styleId è una prova dello stile in uso: si segna quale, così resta lì anche se poi lo stile cambia
    test.styleId ??= narrativeKey(s.narrativeStyle);
    s.styleTests.push(test);
    addLog(s, "screenwriter", `Prova di stile narrativo: ${input.prompt.slice(0, 80)}`);
  });
  return test;
}

export async function updateStyleTest(storyId: string, testId: string, patch: { analysis?: string; output?: string }): Promise<void> {
  await updateStory(storyId, (s) => {
    const t = s.styleTests.find((t) => t.id === testId);
    if (!t) throw new Error(`Prova ${testId} non trovata`);
    if (patch.analysis !== undefined) t.analysis = patch.analysis;
    if (patch.output !== undefined) t.output = patch.output;
  });
}

export async function removeStyleTest(storyId: string, testId: string): Promise<void> {
  await updateStory(storyId, (s) => {
    s.styleTests = s.styleTests.filter((t) => t.id !== testId);
  });
}

/** Chiave dello stile per le prove: l'id dello stile proposto da cui è partito, o "own" per uno tutto suo. */
export const narrativeKey = (n?: NarrativeStyle): string => n?.preset ?? "own";

/** Testo da mettere nel contesto di chi scrive dialoghi e didascalie. */
export function narrativeStyleBlock(story: Story): string {
  return story.narrativeStyle ? narrativeBlock(story.narrativeStyle) : "";
}

/** Testo di uno stile narrativo qualsiasi (della storia o proposto). */
export function narrativeBlock(n: NarrativeStyle, title = "STILE NARRATIVO"): string {
  return [
    n.name ? `${title}: ${n.name}` : title,
    n.voice && `Voce: ${n.voice}`,
    n.tone && `Tono: ${n.tone}`,
    n.pacing && `Ritmo: ${n.pacing}`,
    n.dialogue && `Dialoghi: ${n.dialogue}`,
    n.rules.length ? `Regole:\n- ${n.rules.join("\n- ")}` : "",
    n.examples.length ? `Esempi:\n${n.examples.map((e) => `«${e}»`).join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
