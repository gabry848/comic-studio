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
  {
    id: "manga",
    label: "Manga",
    description: "Manga giapponese in bianco e nero: retini, linee cinetiche, occhi espressivi.",
    name: "Manga",
    kind: "manga",
    basePrompt:
      "black and white Japanese manga art, crisp fine ink lines, screentone shading, speed lines and dramatic effects, expressive large eyes, dynamic angles, high contrast printed manga page look",
    palette: "bianco e nero con retini grigi",
    avoid: "color, painterly rendering, photorealism, 3D render, western comic coloring",
  },
  {
    id: "noir",
    label: "Noir",
    description: "Ombre nette e nero pieno, come un giallo anni '40: pioggia, lampioni, mistero.",
    name: "Noir",
    kind: "noir",
    basePrompt:
      "film noir graphic novel, stark chiaroscuro, heavy solid black shadows, high contrast ink, dramatic low-key lighting, rain and street lamps, moody cinematic framing, sparse limited color",
    palette: "quasi monocromo, neri pieni con un solo colore d'accento (rosso o giallo)",
    avoid: "bright cheerful colors, soft even lighting, cartoon proportions, pastel tones",
  },
  {
    id: "watercolor",
    label: "Acquerello",
    description: "Come un libro illustrato: acquerelli morbidi, carta che si vede, atmosfera delicata.",
    name: "Acquerello",
    kind: "acquerello",
    basePrompt:
      "watercolor storybook illustration, soft translucent washes, visible paper texture, loose delicate pencil and ink lines, gentle color bleeding at the edges, warm dreamy atmosphere",
    palette: "toni tenui e luminosi, sfumature acquose",
    avoid: "hard black outlines, flat digital colors, photorealism, harsh contrast, 3D render",
  },
  {
    id: "ligne-claire",
    label: "Linea chiara",
    description: "La scuola franco-belga: linea sottile e uniforme, colori piatti, sfondi precisi.",
    name: "Linea chiara",
    kind: "linea chiara",
    basePrompt:
      "ligne claire Franco-Belgian comic style, clean uniform thin black outlines, flat bright colors without shading or hatching, detailed realistic backgrounds, clear readable staging, classic European album look",
    palette: "colori piatti, chiari e luminosi",
    avoid: "hatching, gradients, heavy shadows, sketchy lines, manga screentones, photorealism",
  },
  {
    id: "vintage",
    label: "Vintage pulp",
    description: "Fumetto anni '50 stampato male, nel modo giusto: retino a punti e carta ingiallita.",
    name: "Vintage pulp",
    kind: "vintage",
    basePrompt:
      "vintage 1950s pulp comic, Ben-Day dot halftone coloring, slightly misregistered CMYK print, yellowed aged newsprint paper, bold retro inking, dramatic poses, classic golden age comic look",
    palette: "primari sbiaditi su carta ingiallita",
    avoid: "modern digital gradients, clean vector look, photorealism, 3D render, anime style",
  },
];

/** Elenco "Fumetto, Realistico, ..." per i prompt dell'agent. */
export const presetLabels = () => STYLE_PRESETS.map((p) => p.label).join(", ");

/** Applica un preset come stile della storia; notes aggiunge richieste dell'autore al prompt. */
export async function applyStylePreset(storyId: string, presetId: string, notes?: string): Promise<Style> {
  const style = presetStyle(presetId, notes);
  await patchStory(storyId, { style, actor: "user", note: `Stile grafico: ${STYLE_PRESETS.find((x) => x.id === presetId)!.label}` });
  return style;
}

/** Lo stile grafico che un preset dà alla storia (notes = richieste in più, in inglese). */
export function presetStyle(presetId: string, notes?: string): Style {
  const p = STYLE_PRESETS.find((x) => x.id === presetId);
  if (!p) throw new Error(`Preset ${presetId} non trovato: ${STYLE_PRESETS.map((x) => x.id).join(", ")}`);
  return {
    name: p.name,
    kind: p.kind,
    basePrompt: notes?.trim() ? `${p.basePrompt}, ${notes.trim()}` : p.basePrompt,
    palette: p.palette,
    avoid: p.avoid,
    preset: p.id,
  };
}
