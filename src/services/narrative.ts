import { NarrativeStyle, type Story, type StyleTest } from "../schemas.js";
import { addLog, newId, updateStory } from "../store.js";

/**
 * Stile narrativo: come viene raccontata la storia. I testi di prova li scrive
 * l'agent con il modello di chat; qui si salvano stile, prove e analisi.
 */

export async function setNarrativeStyle(storyId: string, patch: Partial<NarrativeStyle>, actor = "director"): Promise<NarrativeStyle> {
  const { story } = await updateStory(storyId, (s) => {
    const defined = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    s.narrativeStyle = NarrativeStyle.parse({ ...(s.narrativeStyle ?? {}), ...defined });
    addLog(s, actor, `Stile narrativo aggiornato: ${Object.keys(defined).join(", ")}`);
  });
  return story.narrativeStyle!;
}

export async function addStyleTest(storyId: string, input: { prompt: string; output: string; analysis?: string; model?: string }): Promise<StyleTest> {
  const test: StyleTest = { id: newId("st"), analysis: "", model: "", ...input, createdAt: new Date().toISOString() };
  await updateStory(storyId, (s) => {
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

/** Testo da mettere nel contesto di chi scrive dialoghi e didascalie. */
export function narrativeStyleBlock(story: Story): string {
  const n = story.narrativeStyle;
  if (!n) return "";
  return [
    "STILE NARRATIVO",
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
