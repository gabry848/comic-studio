import { patchStory, type Style } from "./core.js";

/**
 * Preset di stile grafico: punti di partenza da scegliere prima dei personaggi.
 * label e description sono per l'autore; il resto finisce nello stile della storia.
 */
export interface StylePreset extends Omit<Style, "preset"> {
  id: string;
  label: string;
  description: string;
}

export const STYLE_PRESETS: StylePreset[] = [
  {
    id: "comic",
    label: "Fumetto",
    description: "Il fumetto classico: contorni neri decisi, colori pieni e un po' di retino.",
    name: "Fumetto classico",
    kind: "fumetto",
    basePrompt:
      "classic comic book art, bold clean black ink outlines, flat cel-shaded colors with subtle halftone dot shading, expressive faces, dynamic composition, printed comic page look",
    palette: "colori pieni e saturi, neri profondi",
    avoid: "photorealism, 3D render, blurry or sketchy lines, watermark",
  },
  {
    id: "realistic",
    label: "Realistico",
    description: "Graphic novel realistica: proporzioni vere, luce da cinema, dettagli curati.",
    name: "Realistico",
    kind: "realistico",
    basePrompt:
      "realistic graphic novel illustration, cinematic lighting, accurate anatomy and proportions, detailed textures, painterly rendering with soft shading, grounded believable faces",
    palette: "toni naturali, luce cinematografica",
    avoid: "cartoon proportions, exaggerated features, flat colors, anime style",
  },
  {
    id: "cartoon",
    label: "Cartoon",
    description: "Da cartone animato: forme tonde, occhi grandi, colori vivaci.",
    name: "Cartoon",
    kind: "cartoon",
    basePrompt:
      "cartoon animation style, thick rounded outlines, simplified shapes, big expressive eyes, bright cheerful flat colors, playful exaggerated proportions, clean vector look",
    palette: "colori vivaci e allegri",
    avoid: "realistic shading, gritty textures, photorealism, dark muddy colors",
  },
  {
    id: "pixel",
    label: "Pixel art",
    description: "Pixel art fitta: tantissimi pixel, ma ognuno ancora visibile, con l'atmosfera dei giochi retrò.",
    name: "Pixel art",
    kind: "pixel art",
    basePrompt:
      "high-density pixel art, many small square pixels that are each still clearly visible, crisp hard pixel edges, no anti-aliasing, limited color palette with dithering for gradients, retro 16-bit game atmosphere with modern detail",
    palette: "palette limitata stile 16-bit, luci calde e ombre fredde",
    avoid: "smooth gradients, blur, anti-aliasing, painterly brushstrokes, vector lines, photorealism",
  },
];

/** Applica un preset come stile della storia; notes aggiunge richieste dell'autore al prompt. */
export async function applyStylePreset(storyId: string, presetId: string, notes?: string): Promise<Style> {
  const p = STYLE_PRESETS.find((x) => x.id === presetId);
  if (!p) throw new Error(`Preset ${presetId} non trovato: ${STYLE_PRESETS.map((x) => x.id).join(", ")}`);
  const style: Style = {
    name: p.name,
    kind: p.kind,
    basePrompt: notes?.trim() ? `${p.basePrompt}, ${notes.trim()}` : p.basePrompt,
    palette: p.palette,
    avoid: p.avoid,
    preset: p.id,
  };
  await patchStory(storyId, { style, actor: "user", note: `Stile grafico: ${p.label}` });
  return style;
}
