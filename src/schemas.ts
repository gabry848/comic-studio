import { z } from "zod";

/**
 * Schema della "Bibbia" di una storia: l'unica fonte di verità condivisa tra
 * regista, sub-agent, coda di generazione e widget.
 */

export const PHASES = [
  "pitching",
  "scripting",
  "design",
  "storyboard",
  "production",
  "lettering",
  "done",
] as const;
export const Phase = z.enum(PHASES);
export type Phase = z.infer<typeof Phase>;

export const SizeClass = z
  .enum(["splash", "wide", "tall", "normal", "small"])
  .describe(
    "Peso della vignetta nella tavola: splash = tavola intera, wide = striscia orizzontale, tall = colonna verticale, normal, small = reazione/dettaglio",
  );
export type SizeClass = z.infer<typeof SizeClass>;

export const Anchor = z.enum([
  "top-left",
  "top",
  "top-right",
  "left",
  "center",
  "right",
  "bottom-left",
  "bottom",
  "bottom-right",
]);
export type Anchor = z.infer<typeof Anchor>;

export const ImageVersion = z.object({
  id: z.string(),
  file: z.string().describe("Percorso relativo alla cartella della storia"),
  width: z.number(),
  height: z.number(),
  engine: z.string(),
  model: z.string(),
  quality: z.string(),
  costUsd: z.number(),
  prompt: z.string(),
  refs: z.array(z.string()).default([]),
  lettering: z
    .enum(["none", "model"])
    .optional()
    .describe("'model' = nuvolette e testo già disegnati nell'immagine dal modello"),
  createdAt: z.string(),
});
export type ImageVersion = z.infer<typeof ImageVersion>;

export const AssetStatus = z.enum(["none", "queued", "generating", "ready", "approved", "failed"]);

export const VisualAsset = z.object({
  status: AssetStatus.default("none"),
  candidates: z.array(ImageVersion).default([]),
  approvedId: z.string().optional(),
  error: z.string().optional(),
});
export type VisualAsset = z.infer<typeof VisualAsset>;

export const CharacterRole = z.enum(["protagonist", "main", "secondary", "extra"]);

export const Character = z.object({
  id: z.string(),
  name: z.string(),
  role: CharacterRole.default("main"),
  visual: z
    .string()
    .describe("Descrizione visiva canonica e dettagliata: età, corporatura, viso, capelli, segni particolari"),
  outfit: z.string().default(""),
  personality: z.string().default(""),
  voice: z.string().default("").describe("Come parla: registro, tic verbali"),
  sheet: VisualAsset.default({ status: "none", candidates: [] }),
});
export type Character = z.infer<typeof Character>;

export const Location = z.object({
  id: z.string(),
  name: z.string(),
  visual: z.string(),
  image: VisualAsset.default({ status: "none", candidates: [] }),
});
export type Location = z.infer<typeof Location>;

export const Style = z.object({
  name: z.string().describe("Nome breve dello stile, es. 'Bande dessinée ligne claire'"),
  kind: z.string().describe("cartoon | manga | realistico | acquerello | noir | ..."),
  basePrompt: z.string().describe("Prompt base in inglese applicato a ogni immagine"),
  palette: z.string().default(""),
  avoid: z.string().default("").describe("Cose da evitare nello stile"),
});
export type Style = z.infer<typeof Style>;

export const PitchReview = z.object({
  scores: z.object({
    originality: z.number().min(0).max(10),
    coherence: z.number().min(0).max(10),
    visual: z.number().min(0).max(10),
    emotion: z.number().min(0).max(10),
  }),
  total: z.number(),
  critique: z.string(),
  rank: z.number().int().min(1),
});

export const Pitch = z.object({
  id: z.string(),
  title: z.string(),
  logline: z.string(),
  premise: z.string(),
  setting: z.string(),
  genre: z.string().default(""),
  tone: z.string().default(""),
  styleSuggestion: z.string().default(""),
  cast: z
    .array(z.object({ name: z.string(), role: z.string(), sketch: z.string() }))
    .default([]),
  twist: z.string().default(""),
  author: z.string().default(""),
  review: PitchReview.optional(),
});
export type Pitch = z.infer<typeof Pitch>;

export const BalloonType = z.enum(["speech", "thought", "caption", "shout", "whisper", "sfx"]);
export const Balloon = z.object({
  type: BalloonType.default("speech"),
  speakerId: z.string().optional().describe("id del personaggio che parla (non per caption/sfx)"),
  text: z.string(),
  anchor: Anchor.optional().describe("Zona della vignetta dove posizionare la nuvoletta"),
  tail: z
    .object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) })
    .optional()
    .describe("Punto (0..1) verso cui punta la codina: di solito la bocca del parlante"),
  x: z.number().min(0).max(1).optional().describe("Centro esplicito (0..1), sovrascrive anchor"),
  y: z.number().min(0).max(1).optional(),
});
export type Balloon = z.infer<typeof Balloon>;

export const PanelCharacter = z.object({
  characterId: z.string(),
  action: z.string().default(""),
  expression: z.string().default(""),
  position: z
    .enum(["left", "center", "right", "foreground", "background"])
    .default("center"),
});

export const PanelStatus = z.enum([
  "draft",
  "queued",
  "generating",
  "review",
  "approved",
  "failed",
]);
export type PanelStatus = z.infer<typeof PanelStatus>;

export const Panel = z.object({
  id: z.string(),
  page: z.number().int().min(1),
  index: z.number().int().min(1).describe("Ordine di lettura nella tavola"),
  size: SizeClass.default("normal"),
  shot: z.string().default("").describe("Inquadratura: campo lungo, piano americano, primo piano, dettaglio, dall'alto..."),
  description: z.string().describe("Cosa si vede, in modo estremamente dettagliato"),
  characters: z.array(PanelCharacter).default([]),
  locationId: z.string().optional(),
  lighting: z.string().default(""),
  mood: z.string().default(""),
  freeSpace: Anchor.optional().describe("Zona da lasciare libera per le nuvolette"),
  balloons: z.array(Balloon).default([]),
  continuity: z
    .boolean()
    .default(true)
    .describe("Usa la vignetta precedente come riferimento di continuità se stesso luogo"),
  extraPrompt: z.string().default(""),
  status: PanelStatus.default("draft"),
  thumb: ImageVersion.optional(),
  versions: z.array(ImageVersion).default([]),
  selectedVersionId: z.string().optional(),
  qa: z
    .object({ ok: z.boolean(), notes: z.string(), at: z.string(), attempt: z.number().default(1) })
    .optional(),
  error: z.string().optional(),
});
export type Panel = z.infer<typeof Panel>;

export const Rect = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() });
export type Rect = z.infer<typeof Rect>;

export const Page = z.object({
  number: z.number().int().min(1),
  templateId: z.string().optional(),
  slots: z.record(z.string(), Rect).default({}).describe("panelId -> rettangolo in pixel di tavola"),
  sheet: ImageVersion.optional().describe("Tavola generata intera (modalità pagina)"),
  useSheet: z.boolean().default(false),
  rendered: z.string().optional().describe("PNG della tavola letterata"),
  renderedAt: z.string().optional(),
});
export type Page = z.infer<typeof Page>;

export const PageFormat = z.object({
  width: z.number().default(1650),
  height: z.number().default(2550),
  margin: z.number().default(60),
  gutter: z.number().default(28),
});

export const Preferences = z.object({
  style: z.string().optional(),
  tone: z.string().optional(),
  pages: z.number().int().min(1).max(40).optional(),
  audience: z.string().optional(),
  surprise: z.number().int().min(0).max(3).optional().describe("0 = classico, 3 = molto inaspettato"),
  autoGates: z.boolean().optional().describe("Se true il regista decide da solo ai gate"),
  lettering: z
    .enum(["model", "code"])
    .optional()
    .describe("model = nuvolette disegnate dal modello d'immagine (default, più belle); code = nuvolette aggiunte via codice (testi modificabili gratis)"),
  notes: z.string().optional(),
});

export const LogEntry = z.object({ at: z.string(), actor: z.string(), msg: z.string() });

export const Story = z.object({
  id: z.string(),
  title: z.string(),
  request: z.string(),
  language: z.string().default("it"),
  createdAt: z.string(),
  updatedAt: z.string(),
  phase: Phase.default("pitching"),
  preferences: Preferences.default({}),
  pitches: z.array(Pitch).default([]),
  selectedPitchId: z.string().optional(),
  synopsis: z.string().default(""),
  style: Style.optional(),
  characters: z.array(Character).default([]),
  locations: z.array(Location).default([]),
  pages: z.array(Page).default([]),
  panels: z.array(Panel).default([]),
  readingDirection: z.enum(["ltr", "rtl"]).default("ltr"),
  pageFormat: PageFormat.default({ width: 1650, height: 2550, margin: 60, gutter: 28 }),
  log: z.array(LogEntry).default([]),
});
export type Story = z.infer<typeof Story>;

/** Input della sceneggiatura scritta dallo Sceneggiatore (senza campi di stato). */
export const ScriptPanelInput = Panel.pick({
  size: true,
  shot: true,
  description: true,
  characters: true,
  locationId: true,
  lighting: true,
  mood: true,
  freeSpace: true,
  balloons: true,
  continuity: true,
  extraPrompt: true,
}).partial({
  size: true,
  shot: true,
  characters: true,
  lighting: true,
  mood: true,
  balloons: true,
  continuity: true,
  extraPrompt: true,
});

export const ScriptPageInput = z.object({
  templateId: z.string().optional().describe("Template di tavola (vedi layout_templates). Se omesso viene scelto in automatico"),
  panels: z.array(ScriptPanelInput).min(1).max(9),
});
