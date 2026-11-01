import { Type } from "@earendil-works/pi-ai";
import type { AgentTool, AgentToolResult } from "@earendil-works/pi-agent-core";
import fs from "node:fs/promises";
import { publish } from "../bus.js";
import { applyNarrativePreset, applyStylePreset, NARRATIVE_PRESETS, narrativePresetLabels, STYLE_PRESETS } from "../presets.js";
import { BIBLE_TOOL_DEFS } from "./bibleTools.js";
import {
  acceptOutdated,
  addPitches,
  addStyleTest,
  addUpload,
  applyLayout,
  approveDesign,
  approveProjectCover,
  approveStoryCover,
  coverForModel,
  approveStyleSample,
  budgetStatus,
  cancelProduction,
  CharacterInput,
  createProject,
  createProjectStory,
  createStory,
  EngineEnum,
  estimateImageCostUsd,
  isPaidEngine,
  exportStory,
  generateProjectCover,
  generateStoryCover,
  generateDesign,
  generateOutfitImages,
  generateLocationViews,
  addLocationViewImage,
  LocationViewInput,
  removeLocationView,
  upsertLocationView,
  OutfitInput,
  removeOutfit,
  setDefaultOutfit,
  upsertOutfit,
  generateNarrativeImage,
  generatePageSheet,
  generateStyleSamples,
  generateThumbnails,
  getConfig,
  imageForModel,
  LetteringEnum,
  listLibrary,
  listProjects,
  listStories,
  listTemplates,
  loadStory,
  LocationInput,
  NarrativeStyle,
  PanelPatch,
  patchStory,
  Phase,
  PitchInput,
  PitchPatch,
  PitchReviewInput,
  Preferences,
  productionStatus,
  projectStories,
  publishToLibrary,
  QualityEnum,
  regeneratePanel,
  removeCastMember,
  renderPages,
  resolveImage,
  reviewPanel,
  reviewPitches,
  ScriptPageInput,
  SceneInput,
  saveScenes,
  trashStory,
  trashProject,
  listTrash,
  restoreTrash,
  loadProject,
  GUIDES,
  readGuide,
  saveScript,
  selectPitch,
  updatePitch,
  setNarrativeStyle,
  setProjectCoverImage,
  setStoryCoverImage,
  startProduction,
  updateProject,
  storyForModel,
  Style,
  TemplateKind,
  updateFromTemplate,
  updatePanel,
  updateStyleTest,
  upsertCast,
  usePageSheet,
  useTemplate,
  useUploadAsSheet,
  outdatedCountsText,
  outdatedDelta,
  outdatedOf,
  outdatedSummary,
  OutdatedTarget,
  outdatedText,
  regenerateOutdated,
  z,
  type Outdated,
  type EngineId,
  type Quality,
  type Section,
} from "../core.js";

/**
 * Tool dell'agent: adattatori sui services del core, con gli stessi nomi dei
 * tool MCP (così le skill dei ruoli valgono anche qui) più libreria, stile
 * narrativo, gate e delega. Gli schemi sono gli zod del core convertiti in JSON Schema.
 */

export interface ToolContext {
  projectId?: string;
  /** File e nome di un'immagine allegata dall'utente in questa chat. */
  attachment(attId: string): { file: string; name: string };
  /** Il regista chiede una decisione all'utente (modalità per parti) o decide da solo. */
  gate(type: GateType, storyId: string, message: string): { wait: boolean };
  /** Lancia un sub-agent con il ruolo indicato e restituisce il suo riassunto. */
  delegate(role: DelegateRole, task: string, signal?: AbortSignal): Promise<string>;
  /** Chiede all'utente sì o no con un dialogo; risponde true solo se conferma. */
  confirm(q: { title: string; message: string; confirmLabel: string }): Promise<boolean>;
}

export const GATE_TYPES = ["pitch", "cast", "storyboard", "production", "other"] as const;
export type GateType = (typeof GATE_TYPES)[number];
export const DELEGATE_ROLES = ["pitch-writer", "pitch-critic", "screenwriter", "dialogue-editor", "continuity", "page-director", "character-designer", "panel-qa"] as const;
export type DelegateRole = (typeof DELEGATE_ROLES)[number];

type Out = string | { text: string; images?: { data: string; mimeType: string }[]; terminate?: boolean };

export interface ToolDef<S extends z.ZodObject = z.ZodObject> {
  name: string;
  label: string;
  description: string;
  schema: S;
  /** Stima in USD delle generazioni che il tool mette in coda (per il tetto della modalità autonoma). */
  estimate?: (args: z.infer<S>) => Promise<number>;
  run: (args: z.infer<S>, ctx: ToolContext, signal?: AbortSignal) => Promise<Out>;
}

function def<S extends z.ZodObject>(d: ToolDef<S>): ToolDef {
  return d as unknown as ToolDef;
}

const json = (summary: string, data: unknown) => `${summary}\n${JSON.stringify(data, null, 1)}`;
const storyId = z.string().describe("id della storia");
const changed = (args: unknown) => {
  const sid = (args as { storyId?: string }).storyId;
  if (sid) publish({ type: "story", storyId: sid });
};

// --- stime di costo (0 per i motori locali o finti)

function paid(engine?: string): boolean {
  return isPaidEngine(engine ?? getConfig().engine);
}

/** Con il motore e il modello delle impostazioni (o il motore chiesto dal tool). */
function imageCost(width: number, height: number, quality: Quality, n = 1, refImages = 0, engine?: EngineId): number {
  return estimateImageCostUsd({ width, height, quality, n, refImages, engine });
}

async function estimatePanels(args: { storyId: string; panelIds?: string[]; pages?: number[]; onlyMissing?: boolean; engine?: string; quality?: Quality }, thumb: boolean) {
  if (!paid(args.engine)) return 0;
  const s = await loadStory(args.storyId);
  let targets = s.panels;
  if (args.panelIds?.length) targets = targets.filter((p) => args.panelIds!.includes(p.id));
  if (args.pages?.length) targets = targets.filter((p) => args.pages!.includes(p.page));
  if (args.onlyMissing ?? true) targets = targets.filter((p) => (thumb ? !p.thumb : p.versions.length === 0 || p.status === "failed"));
  const cfg = getConfig();
  const q = args.quality ?? (thumb ? cfg.thumbQuality : cfg.defaultQuality);
  return targets.length * imageCost(1024, 1536, q, 1, thumb ? 0 : 3, args.engine as EngineId | undefined);
}

// --- catalogo

export const TOOL_DEFS: ToolDef[] = [
  def({
    name: "story_create",
    label: "Nuova storia",
    description: "Crea una nuova storia nel progetto corrente o in quello indicato (Bibbia vuota in fase 'pitching'). Restituisce lo storyId.",
    schema: z.object({
      projectId: z.string().optional().describe("progetto in cui crearla; di default quello aperto"),
      request: z.string().describe("Richiesta dell'utente, parola per parola"),
      title: z.string().optional(),
      language: z.string().default("it"),
      preferences: Preferences.optional(),
    }),
    run: async ({ projectId, ...a }, ctx) => {
      const pid = projectId ?? ctx.projectId;
      const s = pid ? await createProjectStory(pid, a) : await createStory(a);
      if (pid) publish({ type: "project", projectId: pid });
      return `Storia creata. storyId=${s.id} (fase: pitching).`;
    },
  }),
  def({
    name: "project_list",
    label: "Elenco progetti",
    description: "Elenca tutti i progetti con idea, data dell'ultima modifica e le loro storie (titolo, fase, tavole).",
    schema: z.object({}),
    run: async () => {
      const list = await listProjects();
      const out = await Promise.all(
        list.map(async (p) => ({
          id: p.id,
          name: p.name,
          brief: p.brief,
          updatedAt: p.updatedAt,
          stories: (await projectStories(p.id).catch(() => [])).map((s) => ({ id: s.id, title: s.title, phase: s.phase, pages: s.pages })),
        })),
      );
      return json(`Progetti (${out.length})`, out);
    },
  }),
  def({
    name: "project_create",
    label: "Nuovo progetto",
    description:
      "Crea un progetto nuovo, vuoto, con nome breve e idea (brief, una o due frasi), e ne disegna subito la copertina in background (con il titolo). Restituisce il projectId.",
    schema: z.object({
      name: z.string().min(1),
      brief: z.string().optional(),
      coverBrief: z.string().optional().describe("Cosa mostra la copertina, ricavato dal nome e dall'idea: soggetto, scena, atmosfera, in inglese"),
      cover: z.boolean().default(true).describe("false solo se l'utente non vuole la copertina"),
    }),
    estimate: async (a) => (a.cover && paid() ? imageCost(1024, 1536, getConfig().defaultQuality) : 0),
    run: async ({ coverBrief, cover, ...a }) => {
      const project = await createProject(a);
      publish({ type: "project", projectId: project.id });
      const done = `Progetto creato: «${project.name}» (projectId=${project.id}, link /p/${project.id}).`;
      if (!cover) return done;
      const pid = project.id;
      try {
        const r = await generateProjectCover(pid, { brief: coverBrief }, () => publish({ type: "project", projectId: pid }));
        publish({ type: "project", projectId: pid });
        return `${done} Copertina in disegno (${r.engine}, ${r.quality}).`;
      } catch (e) {
        return `${done} Copertina non avviata: ${(e as Error).message}`;
      }
    },
  }),
  def({
    name: "project_update",
    label: "Aggiorno il progetto",
    description: "Cambia nome o idea (brief, una o due frasi) di un progetto: di default quello aperto.",
    schema: z.object({ projectId: z.string().optional(), name: z.string().min(1).optional(), brief: z.string().optional() }),
    run: async (a, ctx) => {
      const pid = a.projectId ?? ctx.projectId;
      if (!pid) throw new Error("Nessun progetto aperto: passa projectId");
      const { project } = await updateProject(pid, (p) => {
        if (a.name) p.name = a.name;
        if (a.brief !== undefined) p.brief = a.brief;
      });
      publish({ type: "project", projectId: project.id });
      return `Progetto aggiornato: «${project.name}».`;
    },
  }),
  def({
    name: "story_list",
    label: "Elenco storie",
    description: "Elenca le storie del progetto corrente (o tutte se non c'è un progetto).",
    schema: z.object({}),
    run: async (_a, ctx) => json("Storie", ctx.projectId ? await projectStories(ctx.projectId) : await listStories()),
  }),
  def({
    name: "story_get",
    label: "Leggi la Bibbia",
    description:
      "Legge la Bibbia della storia. Chiedi solo le sezioni che ti servono: overview, pitches, cast, script, production, narrative (stile narrativo, prove, prove di stile grafico), log.",
    schema: z.object({
      storyId,
      sections: z.array(z.enum(["overview", "pitches", "cast", "script", "production", "narrative", "log"])).default(["overview", "cast", "production"]),
    }),
    run: async (a) => JSON.stringify(storyForModel(await loadStory(a.storyId), a.sections as Section[]), null, 1),
  }),
  def({
    name: "story_update",
    label: "Aggiorna la storia",
    description: "Aggiorna titolo, fase, preferenze, sinossi/trattamento, stile grafico (basePrompt in inglese), verso di lettura.",
    schema: z.object({
      storyId,
      title: z.string().optional(),
      phase: Phase.optional(),
      preferences: Preferences.partial().optional(),
      synopsis: z.string().optional(),
      style: Style.optional(),
      readingDirection: z.enum(["ltr", "rtl"]).optional(),
      note: z.string().optional(),
    }),
    run: async ({ storyId: sid, ...patch }) => `Storia aggiornata (fase: ${(await patchStory(sid, patch)).phase}).`,
  }),
  def({
    name: "style_preset_apply",
    label: "Stile grafico",
    description: `Imposta lo stile grafico della storia da un preset: ${STYLE_PRESETS.map((p) => `${p.id} = ${p.label} (${p.description})`).join("; ")}. notes aggiunge richieste dell'utente al prompt (in inglese, es. "pastel colors, rainy mood").`,
    schema: z.object({ storyId, presetId: z.enum(STYLE_PRESETS.map((p) => p.id) as [string, ...string[]]), notes: z.string().optional() }),
    run: async (a) => {
      const style = await applyStylePreset(a.storyId, a.presetId, a.notes);
      return `Stile grafico impostato: ${style.name}.`;
    },
  }),
  def({
    name: "pitches_add",
    label: "Aggiungi soggetti",
    description: "Salva uno o più pitch (soggetti). Ogni pitch riceve un id.",
    schema: z.object({ storyId, pitches: z.array(PitchInput).min(1).max(6) }),
    run: async (a) => `Salvati pitch: ${(await addPitches(a.storyId, a.pitches)).join(", ")}`,
  }),
  def({
    name: "pitches_review",
    label: "Valuta i soggetti",
    description: "Salva le valutazioni del critico: punteggi 0-10 (originalità, coerenza, resa visiva, emozione), critica e posizione.",
    schema: z.object({ storyId, reviews: z.array(PitchReviewInput).min(1) }),
    run: async (a) => {
      const { missing } = await reviewPitches(a.storyId, a.reviews);
      if (missing.length) throw new Error(`Pitch non trovati: ${missing.join(", ")}`);
      return "Valutazioni salvate.";
    },
  }),
  def({
    name: "pitch_update",
    label: "Modifica una trama",
    description:
      "Modifica un pitch (una trama proposta) già salvato: passa solo i campi da cambiare, es. premise (il riassunto), cast, twist (colpo di scena), beats (la scaletta a blocchi [{title, text}] in ordine). beats e cast si passano sempre interi: per cambiare un blocco rimanda tutta la scaletta con quel blocco cambiato.",
    schema: z.object({ storyId, pitchId: z.string(), patch: PitchPatch }),
    run: async (a) => `Aggiornato «${(await updatePitch(a.storyId, a.pitchId, a.patch, "director")).title}»: ${Object.keys(a.patch).join(", ")}.`,
  }),
  def({
    name: "pitch_select",
    label: "Scegli il soggetto",
    description: "Registra il pitch scelto e porta la storia in fase 'scripting'. Le richieste dell'utente vanno in notes.",
    schema: z.object({ storyId, pitchId: z.string(), notes: z.string().optional() }),
    run: async (a) => `Scelto «${(await selectPitch(a.storyId, a.pitchId, a.notes)).title}». Fase: scripting.`,
  }),
  def({
    name: "cast_upsert",
    label: "Crea/modifica cast e luoghi",
    description:
      "Crea o aggiorna personaggi e luoghi (riconosciuti per id o nome). description = testo per l'autore in italiano; visual = prompt per il modello d'immagine. Le comparse (role 'extra') non ricevono model sheet.",
    schema: z.object({ storyId, characters: z.array(CharacterInput).default([]), locations: z.array(LocationInput).default([]) }),
    run: async (a) => json("Cast aggiornato.", await upsertCast(a.storyId, a)),
  }),
  def({
    name: "cast_remove",
    label: "Togli personaggio o luogo",
    description:
      "Toglie un personaggio o un luogo dalla storia. Usalo solo se l'utente lo chiede. Non si può togliere ciò che è già nelle vignette (o nelle scene) della storia, né dalla Bibbia del progetto ciò che una storia usa.",
    schema: z.object({ storyId, kind: z.enum(["character", "location"]), id: z.string() }),
    run: async (a) => {
      await removeCastMember(a.storyId, a.kind, a.id);
      return "Rimosso.";
    },
  }),
  def({
    name: "design_generate",
    label: "Genera model sheet e luoghi",
    description:
      "Mette in coda model sheet dei personaggi (più varianti) e immagini dei luoghi. Le immagini caricate dall'utente vengono usate come riferimento. Senza id genera ciò che non ha ancora proposte. Risponde subito.",
    schema: z.object({
      storyId,
      characterIds: z.array(z.string()).optional(),
      locationIds: z.array(z.string()).optional(),
      variants: z.number().int().min(1).max(4).default(2),
      autoApprove: z.boolean().default(false).describe("Approva subito la prima immagine generata: usalo con variants=1 per le modifiche chieste in chat"),
      keepIdentity: z
        .boolean()
        .default(false)
        .describe("Parte dalla model sheet attuale: stessa persona (viso, fisico), cambia solo ciò che dicono le note. Usalo per cambiare vestito, non per cambiare l'aspetto"),
      engine: EngineEnum.optional(),
      quality: QualityEnum.optional(),
    }),
    estimate: async (a) => {
      if (!paid(a.engine)) return 0;
      const s = await loadStory(a.storyId);
      const chars = a.characterIds ? a.characterIds.length : s.characters.filter((c) => c.role !== "extra" && !c.sheet.candidates.length).length;
      const locs = a.locationIds ? a.locationIds.length : s.locations.filter((l) => !l.image.candidates.length).length;
      const q = a.quality ?? getConfig().defaultQuality;
      return chars * imageCost(1536, 1024, q, a.variants, 0, a.engine) + locs * imageCost(1536, 1024, q, 1, 0, a.engine);
    },
    run: async ({ storyId: sid, ...opts }) => {
      const r = await generateDesign(sid, opts);
      return r.queued.length ? `In coda (${r.engine}, ${r.quality}): ${r.queued.join(", ")}.` : "Niente da generare: tutti hanno già proposte.";
    },
  }),
  def({
    name: "design_approve",
    label: "Approva model sheet o luogo",
    description: "Approva la proposta scelta per un personaggio o un luogo: diventa il riferimento delle vignette.",
    schema: z.object({ storyId, kind: z.enum(["character", "location"]), id: z.string(), imageId: z.string() }),
    run: async (a) => {
      const r = await approveDesign(a.storyId, a.kind, a.id, a.imageId);
      return `Approvato ${r.name}. Da approvare ancora: ${r.remaining}.`;
    },
  }),
  def({
    name: "upload_use",
    label: "Usa immagine caricata",
    description: "Usa direttamente un'immagine caricata dall'utente come model sheet (o immagine del luogo) approvata.",
    schema: z.object({ storyId, kind: z.enum(["character", "location"]), id: z.string(), uploadId: z.string() }),
    run: async (a) => {
      await useUploadAsSheet(a.storyId, a.kind, a.id, a.uploadId);
      return "Immagine approvata come riferimento.";
    },
  }),
  def({
    name: "reference_add",
    label: "Salva immagini di riferimento",
    description:
      "Salva immagini allegate dall'utente in chat (id att_… nel blocco <allegati>) come riferimento di un personaggio o di un luogo. Da quel momento design_generate le passa al modello d'immagine.",
    schema: z.object({ storyId, kind: z.enum(["character", "location"]), id: z.string(), attachmentIds: z.array(z.string()).min(1) }),
    run: async (a, ctx) => {
      const saved: string[] = [];
      for (const att of a.attachmentIds) {
        const { file, name } = ctx.attachment(att);
        saved.push((await addUpload(a.storyId, a.kind, a.id, await fs.readFile(file), name)).id);
      }
      return `Salvate ${saved.length} immagini di riferimento (${saved.join(", ")}).`;
    },
  }),
  def({
    name: "location_view_upsert",
    label: "Vista di un luogo",
    description:
      "Aggiunge o modifica una vista di un luogo (riconosciuta per id o nome): un'altra inquadratura dello stesso posto, es. 'Dall'alto', 'Dal molo', 'Interno'. name breve in italiano, description per l'autore, visual = punto di vista preciso in inglese (es. \"bird's-eye view from above the square, the fountain in the centre\"). Si disegna partendo dall'immagine principale del luogo: stesso posto, cambia solo il punto di vista. attachmentId = immagine allegata dall'utente che mostra proprio questa vista: diventa la versione in uso. draw: disegna subito (default: sì senza allegato, no con l'allegato; con l'allegato e draw=true la ridisegna nello stile della storia).",
    schema: LocationViewInput.extend({
      storyId,
      locationId: z.string(),
      attachmentId: z.string().optional().describe("Immagine allegata in chat (att_…) per questa vista"),
      draw: z.boolean().optional().describe("Disegna subito la vista"),
    }),
    estimate: async (a) => ((a.draw ?? !a.attachmentId) && paid() ? imageCost(1536, 1024, getConfig().defaultQuality, 1, 2) : 0),
    run: async ({ storyId: sid, locationId, attachmentId, draw, ...v }, ctx) => {
      const id = await upsertLocationView(sid, locationId, v);
      if (attachmentId) {
        const { file, name } = ctx.attachment(attachmentId);
        await addLocationViewImage(sid, locationId, await fs.readFile(file), { viewId: id, label: name });
      }
      if (!(draw ?? !attachmentId)) return `Vista salvata: ${id}${attachmentId ? " (con l'immagine allegata)" : ""}.`;
      const r = await generateLocationViews(sid, locationId, { viewIds: [id] });
      return `Vista salvata (${id}) e in disegno (${r.engine}, ${r.quality}).`;
    },
  }),
  def({
    name: "location_view_remove",
    label: "Togli una vista",
    description: "Toglie una vista di un luogo. Solo se l'utente lo chiede: le vignette che la usavano tornano all'immagine principale del luogo.",
    schema: z.object({ storyId, locationId: z.string(), viewId: z.string() }),
    run: async (a) => {
      await removeLocationView(a.storyId, a.locationId, a.viewId);
      return "Vista tolta.";
    },
  }),
  def({
    name: "location_view_generate",
    label: "Disegna le viste",
    description: "Ridisegna viste esistenti di un luogo (una versione nuova ciascuna, che diventa quella in uso). Senza viewIds disegna quelle che non hanno ancora un'immagine.",
    schema: z.object({ storyId, locationId: z.string(), viewIds: z.array(z.string()).optional(), engine: EngineEnum.optional(), quality: QualityEnum.optional() }),
    estimate: async (a) => {
      if (!paid(a.engine)) return 0;
      const l = (await loadStory(a.storyId)).locations.find((x) => x.id === a.locationId);
      const n = a.viewIds?.length ?? l?.views.filter((v) => !v.image.candidates.length).length ?? 0;
      return n * imageCost(1536, 1024, a.quality ?? getConfig().defaultQuality, 1, 2, a.engine);
    },
    run: async ({ storyId: sid, locationId, ...opts }) => {
      const r = await generateLocationViews(sid, locationId, opts);
      return r.queued.length ? `In coda: ${r.queued.join(", ")}.` : "Niente da disegnare: tutte le viste hanno già un'immagine (passa viewIds per ridisegnarle).";
    },
  }),
  def({
    name: "outfit_upsert",
    label: "Guardaroba",
    description:
      "Aggiunge o modifica un vestito nel guardaroba di un personaggio (riconosciuto per id o nome): description per l'autore, visual = prompt del vestito. Con draw=true (default) lo disegna subito sulla versione attuale del personaggio, con la stessa faccia e lo stesso fisico. scope: all (default) = vale per tutte le versioni e si ridisegna da solo quando nasce una versione nuova del personaggio; version = solo per la versione attuale.",
    schema: OutfitInput.extend({ storyId, characterId: z.string(), draw: z.boolean().default(true).describe("Disegna subito il vestito") }),
    estimate: async (a) => (a.draw && paid() ? imageCost(1536, 1024, getConfig().defaultQuality, 1, 4) : 0),
    run: async ({ storyId: sid, characterId, draw, ...o }) => {
      const id = await upsertOutfit(sid, characterId, o);
      if (!draw) return `Vestito salvato: ${id}`;
      const r = await generateOutfitImages(sid, characterId, { outfitIds: [id] });
      return `Vestito salvato (${id}) e in disegno (${r.engine}, ${r.quality}).`;
    },
  }),
  def({
    name: "outfit_remove",
    label: "Togli un vestito",
    description: "Toglie un vestito dal guardaroba. Solo se l'utente lo chiede.",
    schema: z.object({ storyId, characterId: z.string(), outfitId: z.string() }),
    run: async (a) => {
      await removeOutfit(a.storyId, a.characterId, a.outfitId);
      return "Vestito tolto.";
    },
  }),
  def({
    name: "outfit_generate",
    label: "Disegna i vestiti",
    description: "Disegna il personaggio con i vestiti del guardaroba (fronte, tre quarti, retro), stessa faccia e fisico. Disegna sempre sulla versione attuale del personaggio; senza outfitIds disegna quelli di questa versione che non hanno ancora un'immagine.",
    schema: z.object({ storyId, characterId: z.string(), outfitIds: z.array(z.string()).optional(), engine: EngineEnum.optional(), quality: QualityEnum.optional() }),
    estimate: async (a) => {
      if (!paid(a.engine)) return 0;
      const c = (await loadStory(a.storyId)).characters.find((x) => x.id === a.characterId);
      const n = a.outfitIds?.length ?? c?.outfits.filter((o) => !o.image.candidates.length).length ?? 0;
      return n * imageCost(1536, 1024, a.quality ?? getConfig().defaultQuality, 1, 4, a.engine);
    },
    run: async ({ storyId: sid, characterId, ...opts }) => {
      const r = await generateOutfitImages(sid, characterId, opts);
      return r.queued.length ? `In coda: ${r.queued.join(", ")}.` : "Niente da disegnare: tutti i vestiti hanno già un'immagine (passa outfitIds per ridisegnarli).";
    },
  }),
  def({
    name: "outfit_make_default",
    label: "Vestito principale",
    description:
      "Rende un vestito del guardaroba il principale della versione attuale del personaggio. Non ridisegna il personaggio e non crea una nuova versione: nelle vignette senza vestito indicato indosserà questo. Se il vestito non ha ancora un'immagine per questa versione, la disegna.",
    schema: z.object({ storyId, characterId: z.string(), outfitId: z.string() }),
    estimate: async () => (paid() ? imageCost(1536, 1024, getConfig().defaultQuality, 1, 4) : 0),
    run: async (a) => {
      const r = await setDefaultOutfit(a.storyId, a.characterId, a.outfitId);
      return `«${r.name}» è ora il vestito principale.${r.drawing ? " Lo disegno per questa versione." : ""}`;
    },
  }),
  def({
    name: "style_samples_generate",
    label: "Prove di stile grafico",
    description:
      "Disegna prove dello stile grafico della storia su una scena d'esempio (subject, in inglese). Economico: qualità bassa. approve=true quando l'utente chiede l'immagine dello stile: la prima prova diventa l'immagine che lo rappresenta.",
    schema: z.object({ storyId, subject: z.string().optional(), n: z.number().int().min(1).max(4).default(1), approve: z.boolean().optional(), engine: EngineEnum.optional() }),
    estimate: async (a) => (paid(a.engine) ? a.n * imageCost(1024, 768, getConfig().thumbQuality, 1, 0, a.engine) : 0),
    run: async ({ storyId: sid, ...opts }) => {
      const r = await generateStyleSamples(sid, opts);
      return `Prove di stile in coda: ${r.n} (${r.engine}, ${r.quality}).`;
    },
  }),
  def({
    name: "style_sample_approve",
    label: "Approva prova di stile",
    description: "Approva una prova di stile grafico come riferimento visivo dello stile.",
    schema: z.object({ storyId, imageId: z.string() }),
    run: async (a) => {
      await approveStyleSample(a.storyId, a.imageId);
      return "Prova di stile approvata.";
    },
  }),
  def({
    name: "narrative_style_set",
    label: "Stile narrativo",
    description: "Imposta o modifica lo stile narrativo: voce, tono, ritmo, dialoghi, regole, esempi. I campi omessi restano invariati.",
    schema: NarrativeStyle.partial().extend({ storyId }),
    run: async ({ storyId: sid, ...patch }) => json("Stile narrativo salvato.", await setNarrativeStyle(sid, patch)),
  }),
  def({
    name: "narrative_image_generate",
    label: "Immagine dello stile narrativo",
    description:
      "Disegna l'immagine che rappresenta lo stile narrativo della storia, come le card degli stili proposti: una scena (subject, in inglese, senza testo) che ne trasmette tono, voce e atmosfera. Sostituisce quella di prima.",
    schema: z.object({ storyId, subject: z.string().optional(), engine: EngineEnum.optional(), quality: QualityEnum.optional() }),
    estimate: async (a) => (paid(a.engine) ? imageCost(1024, 1280, a.quality ?? "medium", 1, 0, a.engine) : 0),
    run: async ({ storyId: sid, ...opts }) => {
      const r = await generateNarrativeImage(sid, opts);
      return `Immagine dello stile narrativo in coda (${r.engine}, ${r.quality}).`;
    },
  }),
  def({
    name: "narrative_preset_apply",
    label: "Stile narrativo proposto",
    description: `Usa uno degli stili narrativi proposti come stile della storia (sostituisce quello di prima; poi si rifinisce con narrative_style_set): ${narrativePresetLabels()}.`,
    schema: z.object({ storyId, presetId: z.enum(NARRATIVE_PRESETS.map((p) => p.id) as [string, ...string[]]) }),
    run: async (a) => json("Stile narrativo applicato.", await applyNarrativePreset(a.storyId, a.presetId)),
  }),
  def({
    name: "narrative_test_save",
    label: "Salva prova narrativa",
    description:
      "Salva una prova dello stile narrativo: scrivi TU il testo (una scena, didascalie, dialoghi) rispettando lo stile, poi salvalo qui con la richiesta e, se c'è, la tua analisi di coerenza.",
    schema: z.object({
      storyId,
      prompt: z.string(),
      output: z.string(),
      analysis: z.string().optional(),
      model: z.string().optional(),
    }),
    run: async ({ storyId: sid, ...t }) => `Prova salvata: ${(await addStyleTest(sid, t)).id}`,
  }),
  def({
    name: "narrative_test_analysis",
    label: "Analisi prova narrativa",
    description: "Salva l'analisi di una prova narrativa già esistente (cosa rispetta lo stile, cosa no, come correggere).",
    schema: z.object({ storyId, testId: z.string(), analysis: z.string() }),
    run: async (a) => {
      await updateStyleTest(a.storyId, a.testId, { analysis: a.analysis });
      return "Analisi salvata.";
    },
  }),
  def({
    name: "script_save",
    label: "Salva la sceneggiatura",
    description:
      "Salva la sceneggiatura vignetta per vignetta. mode='replace' sostituisce tutto, 'append' aggiunge tavole, 'pages' sostituisce da startPage. Calcola subito l'impaginazione. Usa gli id di cast_upsert. Con scenes definisci giorno, ora e vestiti di ogni scena e collega le vignette con sceneId.",
    schema: z.object({
      storyId,
      scenes: z.array(SceneInput).optional().describe("Scene (giorno, ora, luogo, vestiti per personaggio, mappa con lati e direzioni): aggiunte o sostituite per id"),
      pages: z.array(ScriptPageInput).min(1).max(40),
      mode: z.enum(["replace", "append", "pages"]).default("replace"),
      startPage: z.number().int().min(1).optional(),
    }),
    run: async ({ storyId: sid, ...input }) => {
      const { layout, warnings } = await saveScript(sid, input);
      return `Sceneggiatura salvata e impaginata.\n${JSON.stringify({ layout }, null, 1)}${warnings.length ? `\nATTENZIONE:\n- ${warnings.join("\n- ")}` : ""}`;
    },
  }),
  def({
    name: "story_trash",
    label: "Elimina la storia",
    description:
      "Sposta una storia nel cestino (si può ripristinare). Usalo solo se l'utente lo chiede: l'interfaccia gli mostra un dialogo sì/no e procedi solo se conferma. Se rifiuta, non insistere.",
    schema: z.object({ storyId }),
    run: async ({ storyId: sid }, ctx) => {
      const story = await loadStory(sid);
      const ok = await ctx.confirm({
        title: `Spostare «${story.title}» nel cestino?`,
        message: "La storia sparisce dal progetto con tutte le sue immagini. Si può ripristinare dal Cestino.",
        confirmLabel: "Sposta nel cestino",
      });
      if (!ok) return "L'utente non ha confermato: la storia resta dov'è.";
      const entry = await trashStory(sid);
      publish({ type: "story", storyId: sid });
      if (entry.projectId) publish({ type: "project", projectId: entry.projectId });
      return `Storia «${entry.name}» spostata nel cestino (voce ${entry.id}).`;
    },
  }),
  def({
    name: "project_trash",
    label: "Elimina il progetto",
    description:
      "Sposta un progetto nel cestino insieme a tutte le sue storie (si può ripristinare). Usalo solo se l'utente lo chiede: l'interfaccia gli mostra un dialogo sì/no e procedi solo se conferma.",
    schema: z.object({ projectId: z.string() }),
    run: async ({ projectId }, ctx) => {
      const project = await loadProject(projectId);
      const ok = await ctx.confirm({
        title: `Spostare il progetto «${project.name}» nel cestino?`,
        message: `${project.storyIds.length ? `Vanno nel cestino anche le sue storie (${project.storyIds.length}).` : "Non ha storie."} Si può ripristinare tutto dal Cestino.`,
        confirmLabel: "Sposta nel cestino",
      });
      if (!ok) return "L'utente non ha confermato: il progetto resta dov'è.";
      const entry = await trashProject(projectId);
      publish({ type: "project", projectId });
      return `Progetto «${entry.name}» spostato nel cestino con ${entry.storyIds.length} storie (voce ${entry.id}).`;
    },
  }),
  def({
    name: "trash_list",
    label: "Cestino",
    description: "Elenca storie e progetti nel cestino, con l'id della voce da passare a trash_restore.",
    schema: z.object({}),
    run: async () => json("Cestino", await listTrash()),
  }),
  def({
    name: "trash_restore",
    label: "Ripristina dal cestino",
    description: "Rimette al suo posto una storia o un progetto del cestino (id della voce da trash_list).",
    schema: z.object({ entryId: z.string() }),
    run: async ({ entryId }) => {
      const entry = await restoreTrash(entryId);
      if (entry.projectId) publish({ type: "project", projectId: entry.projectId });
      for (const id of entry.storyIds) publish({ type: "story", storyId: id });
      return `Ripristinato: ${entry.kind === "project" ? "progetto" : "storia"} «${entry.name}».`;
    },
  }),
  def({
    name: "guide_read",
    label: "Guida di mestiere",
    description:
      "Legge una guida della redazione: dialogo (battute credibili, sottotesto, voci), recitazione (espressioni e linguaggio del corpo), continuita (giorni, ore, vestiti, didascalie di tempo, lati e direzioni), vignetta (come descrivere una vignetta per il modello d'immagine), azione (scene d'azione per fasi, segni di movimento, effetti sonori). Leggila prima di scrivere o correggere quella parte.",
    schema: z.object({ guide: z.enum(GUIDES) }),
    run: async (a) => readGuide(a.guide),
  }),
  def({
    name: "scenes_save",
    label: "Salva le scene",
    description:
      "Aggiunge o sostituisce scene per id (giorno, momento della giornata, luogo, vestito di ogni personaggio, note di continuità, mappa con lati e direzioni) senza toccare la sceneggiatura. remove toglie scene. Collega le vignette con panel_update (sceneId). Restituisce i problemi di continuità.",
    schema: z.object({ storyId, scenes: z.array(SceneInput).optional(), remove: z.array(z.string()).optional() }),
    run: async ({ storyId: sid, ...a }) => {
      const { warnings } = await saveScenes(sid, a);
      return `Scene salvate.${warnings.length ? `\nCONTINUITÀ:\n- ${warnings.join("\n- ")}` : " Nessun problema di continuità."}`;
    },
  }),
  def({
    name: "panel_update",
    label: "Modifica una vignetta",
    description: "Modifica una vignetta (descrizione, inquadratura, personaggi, nuvolette, peso, zona libera, versione). Non rigenera l'immagine.",
    schema: PanelPatch.extend({ storyId, panelId: z.string() }),
    run: async ({ storyId: sid, panelId, ...patch }) => {
      const r = await updatePanel(sid, panelId, patch);
      return `Vignetta aggiornata.${r.bakedLettering ? " Le nuvolette sono disegnate nell'immagine: rigenera la vignetta per vedere il nuovo testo." : ""}`;
    },
  }),
  def({
    name: "layout_templates",
    label: "Template di tavola",
    description: "Elenca i template di impaginazione (numero di vignette, pesi, uso consigliato).",
    schema: z.object({ panels: z.number().int().min(1).max(9).optional() }),
    run: async (a) => json("Template", listTemplates(a.panels)),
  }),
  def({
    name: "layout_apply",
    label: "Applica impaginazione",
    description: "Imposta il template di una tavola, o ricalcola tutto se ometti page/templateId.",
    schema: z.object({ storyId, page: z.number().int().optional(), templateId: z.string().optional() }),
    run: async ({ storyId: sid, ...a }) => json("Impaginazione aggiornata.", await applyLayout(sid, a)),
  }),
  def({
    name: "thumbnails_generate",
    label: "Genera i thumbnail",
    description: "Bozze veloci ed economiche delle vignette per controllare inquadrature e ritmo. Risponde subito.",
    schema: z.object({
      storyId,
      pages: z.array(z.number().int()).optional(),
      panelIds: z.array(z.string()).optional(),
      engine: EngineEnum.optional(),
      onlyMissing: z.boolean().default(true),
    }),
    estimate: (a) => estimatePanels(a, true),
    run: async ({ storyId: sid, ...opts }) => {
      const r = await generateThumbnails(sid, opts);
      return `Thumbnail in coda: ${r.queued.length} (${r.engine}, ${r.quality}).`;
    },
  }),
  def({
    name: "production_start",
    label: "Avvia la produzione",
    description:
      "Mette in coda le vignette definitive (prompt + model sheet + luogo + vignetta precedente). Di default genera solo quelle senza immagine o fallite. Risponde subito.",
    schema: z.object({
      storyId,
      pages: z.array(z.number().int()).optional(),
      panelIds: z.array(z.string()).optional(),
      onlyMissing: z.boolean().default(true),
      engine: EngineEnum.optional(),
      quality: QualityEnum.optional(),
      lettering: LetteringEnum.optional(),
    }),
    estimate: (a) => estimatePanels(a, false),
    run: async ({ storyId: sid, ...opts }) => {
      const r = await startProduction(sid, opts);
      if (!r.queued.length) return "Nessuna vignetta da generare.";
      return `Produzione avviata: ${r.queued.length} vignette (${r.engine}, ${r.quality}).${r.warnings.length ? `\nAvvisi: ${r.warnings.join("; ")}` : ""}`;
    },
  }),
  def({
    name: "outdated_list",
    label: "Immagini da aggiornare",
    description:
      "Elenca model sheet, ambienti, vignette e bozze disegnati prima di modifiche che li riguardano (stile, aspetto dei personaggi, ambienti, scene, sceneggiatura, impaginazione), con il motivo, cosa è pronto da ridisegnare e il costo stimato. Una descrizione per l'autore non conta: conta solo ciò che entra nei prompt.",
    schema: z.object({ storyId }),
    run: async (a) => {
      const story = await loadStory(a.storyId);
      const out = outdatedOf(story);
      const sum = outdatedSummary(story, out);
      if (!sum.items.length) return "Niente da aggiornare: le immagini in uso corrispondono alla storia.";
      return [
        `Da aggiornare: ${outdatedCountsText(sum.counts)}.`,
        `Pronte da ridisegnare: ${sum.ready.length}${sum.readyCostUsd ? ` (circa ${sum.readyCostUsd.toFixed(2)} $)` : ""}${sum.waiting ? `; ${sum.waiting} vignette aspettano prima le model sheet o gli ambienti nuovi` : ""}.`,
        outdatedText(story, out),
      ].join("\n");
    },
  }),
  def({
    name: "outdated_update",
    label: "Aggiorna le immagini rimaste indietro",
    description:
      "action=regenerate ridisegna in ordine le immagini da aggiornare pronte (model sheet e ambienti con una versione approvata subito; bozze e vignette che non aspettano altro): le vignette che usano una model sheet in rifacimento vanno rilanciate dopo, quando è pronta. action=accept le tiene come sono e non risultano più da aggiornare. items limita a quelle indicate (kind + id da outdated_list), altrimenti tutte. Rigenerare costa: fallo solo se l'utente lo chiede.",
    schema: z.object({ storyId, action: z.enum(["regenerate", "accept"]), items: z.array(OutdatedTarget).optional() }),
    estimate: async (a) => {
      if (a.action !== "regenerate") return 0;
      const sum = outdatedSummary(await loadStory(a.storyId));
      return a.items ? sum.readyCostUsd * (sum.ready.filter((r) => a.items!.some((t) => t.kind === r.kind && t.id === r.id)).length / Math.max(1, sum.ready.length)) : sum.readyCostUsd;
    },
    run: async (a) => {
      if (a.action === "accept") {
        const r = await acceptOutdated(a.storyId, a.items ?? "all");
        return r.accepted.length ? `Tenute così come sono: ${r.accepted.join(", ")}.` : "Niente da aggiornare.";
      }
      const r = await regenerateOutdated(a.storyId, a.items);
      if (!r.queued.length) return r.waiting ? `Niente di pronto: ${r.waiting} vignette aspettano le model sheet o gli ambienti in rifacimento.` : "Niente da ridisegnare.";
      return `In coda: ${r.text}.${r.waiting ? ` ${r.waiting} vignette aspettano le nuove model sheet o i nuovi ambienti: quando sono pronti rilancia outdated_update.` : ""}`;
    },
  }),
  def({
    name: "production_status",
    label: "Stato della produzione",
    description: "Avanzamento della storia. Con waitSeconds (max 120) attende che la coda si svuoti prima di rispondere.",
    schema: z.object({ storyId, waitSeconds: z.number().int().min(0).max(120).default(0) }),
    run: async (a) => json("Stato produzione", await productionStatus(a.storyId, a.waitSeconds)),
  }),
  def({
    name: "production_cancel",
    label: "Ferma la produzione",
    description: "Annulla le vignette e le tavole ancora in coda della storia (non copertine, personaggi o vestiti).",
    schema: z.object({ storyId }),
    run: async (a) => `Annullati ${await cancelProduction(a.storyId)} lavori di produzione.`,
  }),
  def({
    name: "panel_regenerate",
    label: "Rigenera una vignetta",
    description: "Rigenera una vignetta (le versioni precedenti restano). fix = correzione concreta da aggiungere al prompt.",
    schema: z.object({ storyId, panelId: z.string(), fix: z.string().optional(), quality: QualityEnum.optional(), engine: EngineEnum.optional(), lettering: LetteringEnum.optional() }),
    estimate: async (a) => (paid(a.engine) ? imageCost(1024, 1536, a.quality ?? getConfig().defaultQuality, 1, 3, a.engine) : 0),
    run: async ({ storyId: sid, panelId, ...opts }) => {
      await regeneratePanel(sid, panelId, opts);
      return "Vignetta in coda per la rigenerazione.";
    },
  }),
  def({
    name: "panel_review",
    label: "Esito QA vignetta",
    description: "Esito del controllo qualità. ok=true approva; ok=false con autoFix rimette in coda con la correzione (massimo 3 tentativi).",
    schema: z.object({ storyId, panelId: z.string(), ok: z.boolean(), notes: z.string(), autoFix: z.boolean().default(true), fix: z.string().optional() }),
    run: async ({ storyId: sid, panelId, ...r }) => (await reviewPanel(sid, panelId, r)).message,
  }),
  def({
    name: "image_view",
    label: "Guarda un'immagine",
    description:
      "Restituisce un'immagine da guardare: vignetta, model sheet, luogo (o una sua vista, con locationId e viewId) o tavola composta. Per le immagini caricate dall'utente passa characterId/locationId e imageId = id dell'upload (story_get cast le elenca in uploads).",
    schema: z.object({
      storyId,
      panelId: z.string().optional(),
      characterId: z.string().optional(),
      locationId: z.string().optional(),
      viewId: z.string().optional().describe("Vista del luogo, con locationId"),
      page: z.number().int().optional(),
      imageId: z.string().optional(),
      maxSide: z.number().int().min(256).max(2048).default(1024),
    }),
    run: async ({ storyId: sid, maxSide, ...target }) => {
      const { file, label } = await resolveImage(sid, target);
      return { text: label, images: [await imageForModel(sid, file, maxSide)] };
    },
  }),
  def({
    name: "page_sheet_generate",
    label: "Genera una tavola intera",
    description: "SPERIMENTALE: genera l'intera tavola in un'unica immagine (effetti tra vignette). Costa di più: usala solo con l'accordo dell'utente.",
    schema: z.object({ storyId, page: z.number().int().min(1), lettering: z.enum(["none", "model"]).default("model"), quality: QualityEnum.default("high"), engine: EngineEnum.optional() }),
    estimate: async (a) => (paid(a.engine) ? imageCost(1360, 2048, a.quality, 1, 4, a.engine) : 0),
    run: async ({ storyId: sid, ...opts }) => {
      const r = await generatePageSheet(sid, opts);
      return `Tavola ${opts.page} in coda come immagine unica (${r.engine}${r.model ? ` ${r.model}` : ""}).`;
    },
  }),
  def({
    name: "page_sheet_use",
    label: "Tavola intera o vignette",
    description: "Sceglie se nel render usare la tavola intera generata (true) o le vignette singole (false).",
    schema: z.object({ storyId, page: z.number().int(), useSheet: z.boolean() }),
    run: async (a) => {
      await usePageSheet(a.storyId, a.page, a.useSheet);
      return `Tavola ${a.page}: ${a.useSheet ? "immagine intera" : "vignette singole"}.`;
    },
  }),
  def({
    name: "pages_render",
    label: "Componi le tavole",
    description: "Compone le tavole con bordi e lettering. Poi controlla almeno la prima con image_view(page).",
    schema: z.object({ storyId, pages: z.array(z.number().int()).optional() }),
    run: async (a) => json("Tavole composte.", await renderPages(a.storyId, { pages: a.pages })),
  }),
  def({
    name: "story_export",
    label: "Esporta il fumetto",
    description: "Esporta in PDF (con copertina) o CBZ.",
    schema: z.object({ storyId, format: z.enum(["pdf", "cbz"]).default("pdf"), cover: z.boolean().default(true) }),
    run: async ({ storyId: sid, ...opts }) => {
      const r = await exportStory(sid, opts);
      return `Esportato ${(opts.format ?? "pdf").toUpperCase()}: ${r.file} (${r.pages} tavole). L'utente lo scarica dalla sezione Lettura.`;
    },
  }),
  def({
    name: "cover_generate",
    label: "Disegna la copertina",
    description:
      "Disegna la copertina della storia (target='story', la stessa del PDF) o del progetto (target='project', la sua immagine nell'elenco). " +
      "Può partire da zero (solo brief), dai personaggi e luoghi di una storia (characterIds/locationIds: le model sheet fanno da riferimento) e/o dalle immagini allegate dall'utente in chat (attachmentIds att_…). " +
      "Per il progetto storyId indica la storia da cui prendere stile, personaggi e luoghi (facoltativo). La prima immagine diventa la copertina; le precedenti restano tra le proposte. Risponde subito.",
    schema: z.object({
      target: z.enum(["story", "project"]).default("story"),
      storyId: z.string().optional().describe("Storia della copertina (target story) o da cui prendere stile e cast (target project)"),
      brief: z.string().optional().describe("Cosa mostra la copertina: scena, composizione, atmosfera, in inglese. Metti qui le richieste dell'utente"),
      characterIds: z.array(z.string()).optional(),
      locationIds: z.array(z.string()).optional(),
      attachmentIds: z.array(z.string()).optional().describe("Immagini allegate dall'utente da usare come riferimento"),
      title: z.boolean().default(true).describe("Disegna il titolo nella copertina; false = immagine senza testo"),
      variants: z.number().int().min(1).max(4).default(1),
      engine: EngineEnum.optional(),
      quality: QualityEnum.optional(),
    }),
    estimate: async (a) => {
      if (!paid(a.engine)) return 0;
      const refs = (a.characterIds?.length ?? 0) + (a.locationIds?.length ?? 0) + (a.attachmentIds?.length ?? 0);
      return imageCost(1024, 1536, a.quality ?? getConfig().defaultQuality, a.variants, refs, a.engine);
    },
    run: async ({ target, storyId: sid, attachmentIds, variants, ...a }, ctx) => {
      const images = [];
      for (const att of attachmentIds ?? []) {
        const { file, name } = ctx.attachment(att);
        images.push({ data: await fs.readFile(file), name });
      }
      const req = { ...a, images, n: variants, storyId: sid };
      if (target === "project") {
        if (!ctx.projectId) throw new Error("Nessun progetto aperto");
        const pid = ctx.projectId;
        const r = await generateProjectCover(pid, req, () => publish({ type: "project", projectId: pid }));
        publish({ type: "project", projectId: pid });
        return `Copertina del progetto in disegno (${r.engine}, ${r.quality}${images.length ? `, ${images.length} immagini dell'utente` : ""}).`;
      }
      if (!sid) throw new Error("Indica la storia (storyId)");
      const r = await generateStoryCover(sid, req);
      return `Copertina della storia in coda (${r.engine}, ${r.quality}${images.length ? `, ${images.length} immagini dell'utente` : ""}). Controlla con production_status.`;
    },
  }),
  def({
    name: "cover_approve",
    label: "Scegli la copertina",
    description: "Sceglie quale proposta usare come copertina della storia o del progetto (gli id sono in story_get overview → cover, o in cover_view).",
    schema: z.object({ target: z.enum(["story", "project"]).default("story"), storyId: z.string().optional(), imageId: z.string() }),
    run: async (a, ctx) => {
      if (a.target === "project") {
        if (!ctx.projectId) throw new Error("Nessun progetto aperto");
        await approveProjectCover(ctx.projectId, a.imageId);
        publish({ type: "project", projectId: ctx.projectId });
      } else {
        if (!a.storyId) throw new Error("Indica la storia (storyId)");
        await approveStoryCover(a.storyId, a.imageId);
        if (ctx.projectId) publish({ type: "project", projectId: ctx.projectId });
      }
      return "Copertina scelta.";
    },
  }),
  def({
    name: "cover_set_image",
    label: "Copertina dall'allegato",
    description: "Usa un'immagine allegata dall'utente così com'è (senza ridisegnarla) come copertina della storia o del progetto. Solo se l'utente vuole proprio quell'immagine.",
    schema: z.object({ target: z.enum(["story", "project"]).default("story"), storyId: z.string().optional(), attachmentId: z.string() }),
    run: async (a, ctx) => {
      const { file, name } = ctx.attachment(a.attachmentId);
      const data = await fs.readFile(file);
      if (a.target === "project") {
        if (!ctx.projectId) throw new Error("Nessun progetto aperto");
        await setProjectCoverImage(ctx.projectId, data, name);
        publish({ type: "project", projectId: ctx.projectId });
      } else {
        if (!a.storyId) throw new Error("Indica la storia (storyId)");
        await setStoryCoverImage(a.storyId, data, name);
        if (ctx.projectId) publish({ type: "project", projectId: ctx.projectId });
      }
      return "Immagine impostata come copertina.";
    },
  }),
  def({
    name: "cover_view",
    label: "Guarda la copertina",
    description: "Restituisce la copertina della storia o del progetto da guardare (quella scelta, o imageId). Usala per controllare titolo e resa prima di dire all'utente che è pronta.",
    schema: z.object({ target: z.enum(["story", "project"]).default("story"), storyId: z.string().optional(), imageId: z.string().optional() }),
    run: async (a, ctx) => {
      if (a.target === "project" && !ctx.projectId) throw new Error("Nessun progetto aperto");
      if (a.target === "story" && !a.storyId) throw new Error("Indica la storia (storyId)");
      const { label, image } = await coverForModel(a.target === "project" ? { projectId: ctx.projectId } : { storyId: a.storyId }, a.imageId);
      return { text: label, images: [image] };
    },
  }),
  def({
    name: "budget_status",
    label: "Budget",
    description: "Spesa per le immagini: limite, speso, rimanente.",
    schema: z.object({}),
    run: async () => json("Budget immagini (USD)", await budgetStatus()),
  }),
  def({
    name: "library_list",
    label: "Libreria template",
    description: "Elenca i template della libreria comune (personaggi, luoghi, stili grafici e narrativi pubblicati).",
    schema: z.object({ kind: TemplateKind.optional() }),
    run: async (a) => json("Libreria", await listLibrary(a.kind)),
  }),
  def({
    name: "library_publish",
    label: "Pubblica nella libreria",
    description: "Pubblica un personaggio, un luogo, lo stile grafico o lo stile narrativo della storia come template per tutti i progetti.",
    schema: z.object({ storyId, kind: TemplateKind, entityId: z.string().optional().describe("id del personaggio o luogo"), name: z.string().optional() }),
    run: async (a) => {
      const t = await publishToLibrary(a.storyId, a.kind, a.entityId, a.name);
      return `Pubblicato «${t.name}» (template ${t.id}, versione ${t.version}).`;
    },
  }),
  def({
    name: "library_use",
    label: "Usa un template",
    description: "Copia un template della libreria nella storia (personaggio, luogo, stile).",
    schema: z.object({ storyId, templateId: z.string() }),
    run: async (a) => json("Template copiato nella storia.", await useTemplate(a.storyId, a.templateId)),
  }),
  def({
    name: "library_update",
    label: "Aggiorna dal template",
    description: "Ricopia nella storia l'ultima versione del template da cui viene l'elemento. Sovrascrive le modifiche locali: chiedi prima all'utente.",
    schema: z.object({ storyId, kind: TemplateKind, entityId: z.string().optional() }),
    run: async (a) => {
      const r = await updateFromTemplate(a.storyId, a.kind, a.entityId);
      return `Aggiornato dal template: v${r.from} → v${r.to}.`;
    },
  }),
  def({
    name: "gate",
    label: "Decisione dell'utente",
    description:
      "Gate del flusso: chiamalo dopo i soggetti (pitch), dopo le model sheet (cast), dopo i thumbnail (storyboard) e prima di una produzione costosa (production). In modalità per parti la corsa si ferma e l'utente decide dall'interfaccia; in modalità autonoma il tool ti dice di decidere tu.",
    schema: z.object({ type: z.enum(GATE_TYPES), storyId, message: z.string().describe("Cosa deve decidere l'utente, in una o due frasi") }),
    run: async (a, ctx) => {
      const { wait } = ctx.gate(a.type, a.storyId, a.message);
      return wait
        ? { text: "Gate aperto: l'interfaccia mostra la scelta all'utente. Fermati qui e aspetta la sua risposta.", terminate: true }
        : "Modalità autonoma: decidi tu, scrivi la scelta in una riga e prosegui.";
    },
  }),
  def({
    name: "delegate",
    label: "Delega a un ruolo",
    description:
      "Affida un compito a un sub-agent specializzato (pitch-writer, pitch-critic, screenwriter, dialogue-editor, continuity, page-director, character-designer, panel-qa). Passa nel task lo storyId, cosa fare e i vincoli dell'utente. Restituisce un riassunto. Puoi chiamarne più di uno insieme.",
    schema: z.object({ role: z.enum(DELEGATE_ROLES), task: z.string() }),
    run: async (a, ctx, signal) => ctx.delegate(a.role, a.task, signal),
  }),
];

TOOL_DEFS.push(...BIBLE_TOOL_DEFS);
const BY_NAME = new Map(TOOL_DEFS.map((d) => [d.name, d]));

export function toolDef(name: string): ToolDef | undefined {
  return BY_NAME.get(name);
}

/** JSON Schema per il modello: dallo zod del core, senza la chiave $schema. */
function parameters(schema: z.ZodObject) {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema, { io: "input" }) as Record<string, unknown>;
  return Type.Unsafe(rest);
}

const outdatedNow = (storyId: string) =>
  loadStory(storyId)
    .then(outdatedOf)
    .catch(() => undefined);

/** Dopo un tool: le immagini che la modifica ha fatto invecchiare, così l'agente lo dice all'utente. */
async function outdatedNote(storyId: string, before: Outdated): Promise<string> {
  const story = await loadStory(storyId).catch(() => undefined);
  if (!story) return "";
  const delta = outdatedDelta(before, outdatedOf(story));
  const { counts, items } = outdatedSummary(story, delta);
  if (!items.length) return "";
  return `\n\nDa aggiornare dopo questa modifica: ${outdatedCountsText(counts)}. Restano come sono finché non si ridisegnano (outdated_update):\n${outdatedText(story, delta)}`;
}

export function buildTools(names: readonly string[], ctx: ToolContext): AgentTool<any>[] {
  return names.map((name) => {
    const d = BY_NAME.get(name);
    if (!d) throw new Error(`Tool sconosciuto: ${name}`);
    return {
      name: d.name,
      label: d.label,
      description: d.description,
      parameters: parameters(d.schema),
      execute: async (_id, params, signal): Promise<AgentToolResult<undefined>> => {
        const args = d.schema.parse(params);
        const sid = (args as { storyId?: string }).storyId;
        const before = sid ? await outdatedNow(sid) : undefined;
        const out = await d.run(args, ctx, signal);
        changed(args);
        const note = before ? await outdatedNote(sid!, before) : "";
        if (typeof out === "string") return { content: [{ type: "text", text: out + note }], details: undefined };
        return {
          content: [{ type: "text", text: out.text + note }, ...(out.images ?? []).map((i) => ({ type: "image" as const, ...i }))],
          details: undefined,
          ...(out.terminate ? { terminate: true } : {}),
        };
      },
    };
  });
}
