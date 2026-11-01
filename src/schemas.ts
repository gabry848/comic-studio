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
  basedOn: z.string().optional().describe("Versione della model sheet da cui è stata disegnata (vestiti)"),
  basis: z
    .record(z.string(), z.string())
    .optional()
    .describe("Impronta di ciò da cui è stata disegnata (dipendenza → hash): dice se stile, personaggi, luoghi o sceneggiatura sono cambiati dopo"),
  createdAt: z.string(),
});
export type ImageVersion = z.infer<typeof ImageVersion>;

export const AssetStatus = z.enum(["none", "queued", "generating", "ready", "approved", "failed"]);

export const EngineEnum = z.enum(["openai", "openrouter", "xai", "comfyui", "drawthings", "mock"]);
export const QualityEnum = z.enum(["low", "medium", "high", "xhigh", "max"]);
export const LetteringEnum = z
  .enum(["model", "code"])
  .describe("model = nuvolette e testi disegnati dal modello dentro la vignetta (default); code = aggiunti dopo via codice");

/** Parametri con cui un elemento è stato messo in coda: servono a riprenderlo uguale dopo un riavvio. */
export const QueuedWith = z.object({
  engine: EngineEnum,
  quality: QualityEnum,
  model: z.string().optional(),
  lettering: z.enum(["none", "model", "code"]).optional(),
  n: z.number().int().optional(),
  autoApprove: z.boolean().optional().describe("Approva subito la prima immagine generata"),
  keepIdentity: z.boolean().optional().describe("Usa la model sheet attuale come riferimento: stessa persona, cambia solo ciò che dicono le note"),
});
export type QueuedWith = z.infer<typeof QueuedWith>;

export const VisualAsset = z.object({
  status: AssetStatus.default("none"),
  candidates: z.array(ImageVersion).default([]),
  approvedId: z.string().optional(),
  error: z.string().optional(),
  queuedWith: QueuedWith.optional(),
});
export type VisualAsset = z.infer<typeof VisualAsset>;

/** Come disegnare una copertina (di storia o di progetto): serve anche a riprenderla dopo un riavvio. */
export const CoverSpec = z.object({
  brief: z.string().default("").describe("Cosa mostra la copertina: scena, composizione, atmosfera (meglio in inglese)"),
  storyId: z.string().optional().describe("Storia da cui prendere stile, personaggi e luoghi (per la copertina del progetto)"),
  characterIds: z.array(z.string()).default([]).describe("Personaggi da mettere in copertina, con la loro model sheet come riferimento"),
  locationIds: z.array(z.string()).default([]),
  refFiles: z.array(z.string()).default([]).describe("Immagini dell'utente usate come riferimento, relative alla cartella del proprietario"),
  title: z.boolean().default(true).describe("Disegna il titolo nella copertina"),
});
export type CoverSpec = z.infer<typeof CoverSpec>;

export const CharacterRole = z.enum(["protagonist", "main", "secondary", "extra"]);

/** Elemento copiato da un template della libreria (per "aggiorna dal template"). */
export const TemplateRef = z.object({ id: z.string(), version: z.number().int() });
export type TemplateRef = z.infer<typeof TemplateRef>;

/** all = vale per tutte le versioni del personaggio (si ridisegna per le versioni nuove); version = solo per alcune versioni. */
export const OutfitScope = z.enum(["all", "version"]);

/**
 * Un vestito del guardaroba di un personaggio. Le sue immagini sono legate alla
 * versione della model sheet da cui sono disegnate (ImageVersion.basedOn).
 */
export const Outfit = z.preprocess(
  // prima c'era una sola versione (sheetId)
  (v) => (v && typeof v === "object" && "sheetId" in v && !("sheetIds" in v) ? { ...v, sheetIds: [(v as { sheetId?: string }).sheetId].filter(Boolean) } : v),
  z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().default("").describe("Per l'autore, in italiano"),
  visual: z.string().default("").describe("Prompt del vestito per il modello d'immagine"),
  image: VisualAsset.default({ status: "none", candidates: [] }),
  scope: OutfitScope.default("all"),
  sheetIds: z.array(z.string()).default([]).describe("Versioni della model sheet a cui appartiene, se scope = version"),
  baseOf: z.string().optional().describe("Vestito di base della versione indicata della model sheet: quello con cui è disegnata"),
  }),
);
export type Outfit = z.infer<typeof Outfit>;

export const Character = z.object({
  id: z.string(),
  name: z.string(),
  role: CharacterRole.default("main"),
  description: z.string().default("").describe("Descrizione per l'autore, in italiano: chi è, com'è, che carattere ha. Non è il prompt"),
  visual: z
    .string()
    .describe("Prompt visivo per il modello d'immagine: età, corporatura, viso, capelli, segni particolari"),
  outfit: z.string().default(""),
  personality: z.string().default(""),
  voice: z.string().default("").describe("Come parla: registro, tic verbali"),
  sheet: VisualAsset.default({ status: "none", candidates: [] }),
  uploads: z.array(ImageVersion).default([]).describe("Immagini fornite dall'autore: riferimenti per la model sheet"),
  templateRef: TemplateRef.optional(),
  outfits: z.array(Outfit).default([]).describe("Guardaroba: vestiti alternativi con la loro immagine"),
  defaultOutfitId: z.string().optional().describe("Non più usato: il vestito principale ora è per versione (mainOutfits)"),
  mainOutfits: z
    .record(z.string(), z.string())
    .default({})
    .describe("Vestito principale per versione della model sheet (id sheet → id vestito); se manca è il vestito di base di quella versione"),
});
export type Character = z.infer<typeof Character>;

/**
 * Un'altra inquadratura dello stesso luogo (dall'alto, dal lato del porto,
 * l'interno...), con le sue versioni: dà alle vignette più contesto dello spazio.
 */
export const LocationView = z.object({
  id: z.string(),
  name: z.string().describe("Nome breve dell'inquadratura, es. 'Dall'alto'"),
  description: z.string().default("").describe("Per l'autore, in italiano"),
  visual: z.string().default("").describe("Punto di vista per il modello d'immagine (meglio in inglese), es. 'bird's-eye view from above the square'"),
  image: VisualAsset.default({ status: "none", candidates: [] }),
});
export type LocationView = z.infer<typeof LocationView>;

export const Location = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().default("").describe("Descrizione per l'autore, in italiano. Non è il prompt"),
  visual: z.string(),
  image: VisualAsset.default({ status: "none", candidates: [] }),
  uploads: z.array(ImageVersion).default([]),
  views: z.array(LocationView).default([]).describe("Altre inquadrature dello stesso luogo, nell'ordine scelto dall'autore"),
  templateRef: TemplateRef.optional(),
});
export type Location = z.infer<typeof Location>;

export const Style = z.object({
  name: z.string().describe("Nome breve dello stile, es. 'Bande dessinée ligne claire'"),
  kind: z.string().describe("cartoon | manga | realistico | acquerello | noir | ..."),
  basePrompt: z.string().describe("Prompt base in inglese applicato a ogni immagine"),
  palette: z.string().default(""),
  avoid: z.string().default("").describe("Cose da evitare nello stile"),
  preset: z.string().optional().describe("Preset da cui è partito lo stile (web app)"),
});
export type Style = z.infer<typeof Style>;

/** Come viene raccontata la storia: guida lo sceneggiatore nei testi di nuvolette e didascalie. */
export const NarrativeStyle = z.object({
  name: z.string().default("").describe("Nome breve dello stile, es. «Noir in prima persona»"),
  preset: z.string().optional().describe("Stile proposto da cui è partito (web app)"),
  voice: z.string().default("").describe("Voce narrante: persona, punto di vista, presenza delle didascalie"),
  tone: z.string().default("").describe("Tono: ironico, malinconico, epico..."),
  pacing: z.string().default("").describe("Ritmo: vignette lente o serrate, silenzi, cliffhanger"),
  dialogue: z.string().default("").describe("Dialoghi: registro, lunghezza delle battute, dialetti"),
  rules: z.array(z.string()).default([]).describe("Regole da rispettare sempre"),
  examples: z.array(z.string()).default([]).describe("Brani d'esempio nello stile"),
});
export type NarrativeStyle = z.infer<typeof NarrativeStyle>;

/** Prova dello stile narrativo: testo generato su richiesta e, se c'è, la sua analisi. */
export const StyleTest = z.object({
  id: z.string(),
  prompt: z.string().describe("Cosa è stato chiesto di scrivere"),
  output: z.string(),
  styleId: z.string().optional().describe("Stile provato: id di uno stile proposto, o assente per quello della storia"),
  analysis: z.string().default(""),
  model: z.string().default(""),
  createdAt: z.string(),
});
export type StyleTest = z.infer<typeof StyleTest>;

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

const PitchCast = z.array(z.object({ name: z.string(), role: z.string(), sketch: z.string() }));
const PitchBeats = z
  .array(z.object({ title: z.string(), text: z.string() }))
  .describe("Scaletta: i passaggi della storia in ordine, a blocchi (titolo breve + cosa succede)");

export const Pitch = z.object({
  id: z.string(),
  title: z.string(),
  logline: z.string(),
  premise: z.string(),
  setting: z.string(),
  genre: z.string().default(""),
  tone: z.string().default(""),
  styleSuggestion: z.string().default(""),
  cast: PitchCast.default([]),
  twist: z.string().default(""),
  beats: PitchBeats.default([]),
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

/** Momento della giornata di una scena: decide la luce delle vignette. */
export const TimeOfDay = z.enum(["dawn", "morning", "midday", "afternoon", "golden-hour", "evening", "night"]);
export type TimeOfDay = z.infer<typeof TimeOfDay>;

/**
 * Scena della storia: un luogo in un momento preciso (giorno e ora), con i
 * vestiti decisi per ogni personaggio. Dentro una scena i vestiti non cambiano;
 * tra una scena e l'altra il salto di tempo va reso chiaro al lettore.
 */
export const Scene = z.object({
  id: z.string().describe("Id breve scelto dallo sceneggiatore, es. 'g2-boccadasse'"),
  day: z.number().int().min(1).describe("Giorno della storia: 1 = primo giorno"),
  time: TimeOfDay.describe("Momento della giornata"),
  label: z.string().default("").describe("Titolo breve per l'autore, in italiano"),
  locationId: z.string().optional(),
  weather: z.string().default("").describe("Tempo atmosferico, se conta (in inglese per il prompt)"),
  outfits: z.record(z.string(), z.string()).default({}).describe("characterId -> outfitId indossato in tutta la scena (ometti per il vestito principale)"),
  notes: z.string().default("").describe("Continuità: oggetti in mano, capelli bagnati, trucco, ferite... (in inglese per il prompt)"),
  staging: z
    .string()
    .default("")
    .describe(
      "Mappa della scena, in inglese: dove stanno sullo schermo luoghi e gruppi, verso dove si muovono, da dove arriva il pericolo (es. 'The trail runs left to right; Monte and Doc ride in from the left; the gunmen fire from the ledges at the upper right, ahead of them'). Vale per tutte le vignette della scena; sinistra e destra sono quelle del lettore",
    ),
});
export type Scene = z.infer<typeof Scene>;

/** Verso dove è rivolto un personaggio sullo schermo, come lo vede il lettore. */
export const ScreenFacing = z.enum(["left", "right", "front", "back"]);
export type ScreenFacing = z.infer<typeof ScreenFacing>;

export const PanelCharacter = z.object({
  characterId: z.string(),
  action: z.string().default(""),
  expression: z
    .string()
    .default("")
    .describe("Recitazione in inglese, fisica e specifica: sguardo, sopracciglia, bocca, postura, mani (es. 'eyes lowered, lips pressed together to hide a smile'). Non un aggettivo solo"),
  position: z
    .enum(["left", "center", "right", "foreground", "background"])
    .default("center"),
  facing: ScreenFacing.optional().describe(
    "Verso dove è rivolto sullo schermo: left/right (di profilo o di tre quarti verso quel bordo), front (verso il lettore), back (di spalle, guarda dentro l'immagine). Coerente con la mappa della scena: se cambia lato rispetto alla vignetta prima, l'azione deve dire che si gira",
  ),
  outfitId: z.string().optional().describe("Vestito del guardaroba in questa vignetta, solo se diverso da quello della scena (es. si cambia in scena)"),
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
  beat: z.string().default("").describe("Il senso della vignetta: cosa deve capire o provare il lettore, compreso il sottotesto (in inglese)"),
  sceneId: z.string().optional().describe("Scena a cui appartiene (giorno, ora, vestiti)"),
  characters: z.array(PanelCharacter).default([]),
  locationId: z.string().optional(),
  locationViewId: z.string().optional().describe("Vista del luogo più vicina all'inquadratura della vignetta (es. quella dall'alto): diventa il riferimento principale del luogo"),
  lighting: z.string().default(""),
  mood: z.string().default(""),
  motion: z
    .string()
    .optional()
    .describe(
      "Segni di movimento da disegnare, in inglese, solo se qualcosa si muove forte o colpisce: chi si muove, da dove a dove e che segno (linee dietro chi si muove, stella d'impatto nel punto di contatto, tratti di vibrazione). Es. 'five thin black motion lines trailing behind Monte's back and boots, along his leap from the saddle to the boulder; a small impact burst where the bullet hits the boulder'. Rende la vignetta una vignetta d'azione",
    ),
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
  queuedWith: QueuedWith.optional(),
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
  renderedFrom: z.array(z.string()).optional().describe("Immagini montate nell'ultima composizione (vignette o tavola intera)"),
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

/**
 * Legami della storia con la Bibbia del progetto: personaggi e ambienti usati
 * (stesso id, tenuti allineati in entrambe le direzioni) e stili ereditati.
 */
export const ProjectLinks = z.object({
  enabled: z.boolean().default(false).describe("La storia usa la Bibbia del progetto"),
  characters: z.array(z.string()).default([]).describe("Personaggi del progetto usati in questa storia"),
  locations: z.array(z.string()).default([]).describe("Ambienti del progetto usati in questa storia"),
  localOnly: z.array(z.string()).default([]).describe("Elementi solo di questa storia ('c:<id>' / 'l:<id>')"),
  style: z.boolean().default(true).describe("Stile grafico ereditato dal progetto (false = personalizzato)"),
  narrative: z.boolean().default(true).describe("Stile narrativo ereditato dal progetto (false = personalizzato)"),
  synced: z.record(z.string(), z.string()).default({}).describe("Impronta di ogni elemento all'ultima sincronizzazione"),
});
export type ProjectLinks = z.infer<typeof ProjectLinks>;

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
  scenes: z.array(Scene).default([]).describe("Scene in ordine di racconto: giorno, ora, vestiti"),
  readingDirection: z.enum(["ltr", "rtl"]).default("ltr"),
  pageFormat: PageFormat.default({ width: 1650, height: 2550, margin: 60, gutter: 28 }),
  log: z.array(LogEntry).default([]),
  projectId: z.string().optional().describe("Progetto della web app a cui appartiene"),
  narrativeStyle: NarrativeStyle.optional(),
  styleTests: z.array(StyleTest).default([]),
  styleSamples: VisualAsset.default({ status: "none", candidates: [] }).describe("Prove di stile grafico"),
  narrativeImage: VisualAsset.default({ status: "none", candidates: [] }).describe("Immagine che rappresenta lo stile narrativo"),
  templateRefs: z.object({ style: TemplateRef.optional(), narrative: TemplateRef.optional() }).default({}),
  cover: VisualAsset.default({ status: "none", candidates: [] }).describe("Copertina della storia"),
  coverSpec: CoverSpec.optional(),
  kind: z.enum(["story", "bible"]).default("story").describe("bible = Bibbia del progetto: cast, ambienti e stili comuni a tutte le storie"),
  // funzione: un oggetto di default sarebbe lo stesso per tutte le storie lette, e le modifiche passerebbero dall'una all'altra
  projectLinks: ProjectLinks.default(() => ({ enabled: false, characters: [], locations: [], localOnly: [], style: true, narrative: true, synced: {} })),
});
export type Story = z.infer<typeof Story>;

/** Input della sceneggiatura scritta dallo Sceneggiatore (senza campi di stato). */
export const ScriptPanelInput = Panel.pick({
  size: true,
  shot: true,
  description: true,
  beat: true,
  sceneId: true,
  characters: true,
  locationId: true,
  locationViewId: true,
  lighting: true,
  mood: true,
  motion: true,
  freeSpace: true,
  balloons: true,
  continuity: true,
  extraPrompt: true,
}).partial({
  size: true,
  shot: true,
  beat: true,
  characters: true,
  lighting: true,
  mood: true,
  balloons: true,
  continuity: true,
  extraPrompt: true,
});

/** Scena scritta dallo sceneggiatore (stessa forma, campi facoltativi riempiti dai default). */
export const SceneInput = Scene.partial({ label: true, weather: true, outfits: true, notes: true, staging: true });
export type SceneInput = z.infer<typeof SceneInput>;

export const ScriptPageInput = z.object({
  templateId: z.string().optional().describe("Template di tavola (vedi layout_templates). Se omesso viene scelto in automatico"),
  panels: z.array(ScriptPanelInput).min(1).max(9),
});
export type ScriptPageInput = z.infer<typeof ScriptPageInput>;

/** Input di cast_upsert: senza id crea, con id (o stesso nome) modifica. */
export const CharacterInput = z.object({
  id: z.string().optional().describe("Ometti per crearne uno nuovo; passa l'id per modificarlo"),
  name: z.string(),
  role: CharacterRole.optional(),
  description: z
    .string()
    .optional()
    .describe("Descrizione per l'autore, in italiano naturale (2-3 frasi): chi è, com'è, che carattere ha. Niente istruzioni per il modello d'immagine"),
  visual: z.string().optional().describe("Prompt visivo per il modello d'immagine, molto preciso (meglio in inglese): non viene mostrato all'autore"),
  outfit: z.string().optional(),
  personality: z.string().optional(),
  voice: z.string().optional(),
});
export type CharacterInput = z.infer<typeof CharacterInput>;

export const OutfitInput = z.object({
  id: z.string().optional().describe("Ometti per un vestito nuovo; passa l'id per modificarlo"),
  name: z.string().describe("Nome breve, es. 'Divisa da guardiano'"),
  description: z.string().optional().describe("Per l'autore, in italiano naturale"),
  visual: z.string().optional().describe("Prompt del vestito per il modello d'immagine, preciso (meglio in inglese)"),
  scope: OutfitScope.optional().describe("all (default) = per tutte le versioni del personaggio, ridisegnato da solo per ogni versione nuova; version = solo per la versione attuale (e per quelle in cui lo rendi principale)"),
});
export type OutfitInput = z.infer<typeof OutfitInput>;

export const LocationInput = z.object({
  id: z.string().optional(),
  name: z.string(),
  description: z.string().optional().describe("Descrizione per l'autore, in italiano naturale (1-2 frasi)"),
  visual: z.string().optional().describe("Prompt visivo per il modello d'immagine (meglio in inglese): non viene mostrato all'autore"),
});
export type LocationInput = z.infer<typeof LocationInput>;

export const LocationViewInput = z.object({
  id: z.string().optional().describe("Ometti per una vista nuova; passa l'id per modificarla"),
  name: z.string().describe("Nome breve, es. 'Dall'alto', 'Dal molo', 'Interno'"),
  description: z.string().optional().describe("Per l'autore, in italiano naturale"),
  visual: z.string().optional().describe("Punto di vista per il modello d'immagine, preciso (meglio in inglese)"),
});
export type LocationViewInput = z.infer<typeof LocationViewInput>;

export const PitchInput = Pitch.omit({ id: true, review: true });
export type PitchInput = z.infer<typeof PitchInput>;

/**
 * Campi modificabili di un pitch già salvato (pitch_update). Senza default:
 * con PitchInput.partial() zod riempirebbe i campi mancanti e li svuoterebbe.
 */
export const PitchPatch = PitchInput.extend({
  genre: z.string(),
  tone: z.string(),
  styleSuggestion: z.string(),
  cast: PitchCast,
  twist: z.string(),
  beats: PitchBeats,
  author: z.string(),
}).partial();
export type PitchPatch = z.infer<typeof PitchPatch>;

export const PitchReviewInput = PitchReview.extend({ pitchId: z.string() });
export type PitchReviewInput = z.infer<typeof PitchReviewInput>;

/** Campi modificabili di una vignetta (panel_update). */
export const PanelPatch = z.object({
  size: SizeClass.optional(),
  shot: z.string().optional(),
  description: z.string().optional(),
  beat: z.string().optional(),
  sceneId: z.string().optional(),
  characters: z.array(PanelCharacter).optional(),
  locationId: z.string().optional(),
  locationViewId: z.string().optional().describe("Vista del luogo da usare come riferimento; stringa vuota per tornare all'immagine principale"),
  lighting: z.string().optional(),
  mood: z.string().optional(),
  motion: z.string().optional().describe("Segni di movimento (speed lines, impact burst...); stringa vuota per toglierli"),
  freeSpace: Anchor.optional(),
  balloons: z.array(Balloon).optional(),
  extraPrompt: z.string().optional(),
  continuity: z.boolean().optional(),
  selectedVersionId: z.string().optional().describe("Torna a una versione precedente dell'immagine"),
});
export type PanelPatch = z.infer<typeof PanelPatch>;
