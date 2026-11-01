import { z } from "zod";
import { Phase, PitchInput, PitchPatch, PitchReviewInput, Preferences, Style } from "../schemas.js";
import { addPitches, GUIDES, patchStory, readGuide, readRoleBrief, reviewPitches, ROLES, selectPitch, updatePitch, studioStatus as getStudioStatus } from "../services/stories.js";
import { storyForModel, type Section } from "../snapshot.js";
import { server } from "../studio.js";
import { createStory, listStories, loadStory } from "../store.js";
import { fail, ok, okJson, safe } from "./util.js";

export const studioStatus = server.tool(
  {
    name: "studio_status",
    title: "Stato dello studio",
    description:
      "Stato dello studio: motori immagine disponibili, budget speso/rimanente, storie esistenti. Usalo all'inizio di ogni sessione.",
    inputSchema: z.object({ checkEngines: z.boolean().default(true).describe("Verifica la raggiungibilità dei motori") }),
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  safe(async ({ checkEngines }) => okJson("Stato di Comic Studio", await getStudioStatus(checkEngines))),
);

export const roleBrief = server.tool(
  {
    name: "role_brief",
    title: "Istruzioni di ruolo",
    description:
      "Restituisce le istruzioni operative di un ruolo della redazione. Il regista la chiama con 'director'; ogni sub-agent la chiama con il proprio ruolo prima di lavorare.",
    inputSchema: z.object({ role: z.enum(ROLES) }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  safe(async ({ role }) => ok(await readRoleBrief(role))),
);

export const guideRead = server.tool(
  {
    name: "guide_read",
    title: "Guida di mestiere",
    description:
      "Legge una guida della redazione: dialogo (battute credibili, sottotesto, voci), recitazione (espressioni e linguaggio del corpo per le vignette), continuita (giorni, ore, vestiti, didascalie di tempo, lati e direzioni), vignetta (come descrivere una vignetta per il modello d'immagine), azione (scene d'azione per fasi, segni di movimento, effetti sonori). Leggila prima di scrivere o correggere quella parte.",
    inputSchema: z.object({ guide: z.enum(GUIDES) }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  safe(async ({ guide }) => ok(await readGuide(guide))),
);

export const storyCreate = server.tool(
  {
    name: "story_create",
    title: "Nuova storia",
    description: "Crea una nuova storia (Bibbia vuota in fase 'pitching'). Restituisce lo storyId da passare a tutti gli altri tool e ai sub-agent.",
    inputSchema: z.object({
      request: z.string().describe("Richiesta dell'utente, parola per parola"),
      title: z.string().optional().describe("Titolo provvisorio"),
      language: z.string().default("it").describe("Lingua dei dialoghi"),
      preferences: Preferences.optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  safe(async ({ request, title, language, preferences }) => {
    const story = await createStory({ request, title, language, preferences });
    return ok(`Storia creata. storyId=${story.id} (fase: pitching). Passa questo id ai sub-agent.`);
  }),
);

export const storyGet = server.tool(
  {
    name: "story_get",
    title: "Leggi la Bibbia",
    description:
      "Legge la Bibbia della storia. Chiedi solo le sezioni che ti servono per non riempire il contesto: overview, pitches, cast, script, production, log.",
    inputSchema: z.object({
      storyId: z.string(),
      sections: z
        .array(z.enum(["overview", "pitches", "cast", "script", "production", "log"]))
        .default(["overview", "cast", "production"]),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  safe(async ({ storyId, sections }) => {
    const story = await loadStory(storyId);
    return ok(JSON.stringify(storyForModel(story, sections as Section[]), null, 1));
  }),
);

export const storyList = server.tool(
  {
    name: "story_list",
    title: "Elenco storie",
    description: "Elenca le storie salvate, dalla più recente.",
    inputSchema: z.object({}),
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  safe(async () => okJson("Storie", await listStories())),
);

export const storyUpdate = server.tool(
  {
    name: "story_update",
    title: "Aggiorna la storia",
    description:
      "Aggiorna i campi generali della Bibbia: titolo, fase, preferenze, sinossi/trattamento, stile grafico, verso di lettura. Aggiunge una nota al log.",
    inputSchema: z.object({
      storyId: z.string(),
      title: z.string().optional(),
      phase: Phase.optional(),
      preferences: Preferences.partial().optional(),
      synopsis: z.string().optional().describe("Trattamento completo della storia (inizio, sviluppo, fine)"),
      style: Style.optional().describe("Stile grafico definitivo: basePrompt in inglese"),
      readingDirection: z.enum(["ltr", "rtl"]).optional(),
      note: z.string().optional().describe("Nota per il log della redazione"),
      actor: z.string().default("director"),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  safe(async ({ storyId, ...patch }) => {
    const story = await patchStory(storyId, patch);
    return ok(`Storia aggiornata (fase: ${story.phase}).`);
  }),
);

export const pitchesAdd = server.tool(
  {
    name: "pitches_add",
    title: "Aggiungi soggetti",
    description: "Salva uno o più pitch (soggetti) scritti da un Soggettista. Ogni pitch riceve un id.",
    inputSchema: z.object({ storyId: z.string(), pitches: z.array(PitchInput).min(1).max(6) }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  safe(async ({ storyId, pitches }) => {
    const ids = await addPitches(storyId, pitches);
    return ok(`Salvati ${ids.length} pitch: ${ids.join(", ")}`);
  }),
);

export const pitchesReview = server.tool(
  {
    name: "pitches_review",
    title: "Valuta i soggetti",
    description: "Salva le valutazioni del Critico: punteggi 0-10 (originalità, coerenza, resa visiva, emozione), critica e posizione in classifica.",
    inputSchema: z.object({
      storyId: z.string(),
      reviews: z.array(PitchReviewInput).min(1),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  safe(async ({ storyId, reviews }) => {
    const { missing } = await reviewPitches(storyId, reviews);
    if (missing.length) return fail(`Pitch non trovati: ${missing.join(", ")}`);
    return ok("Valutazioni salvate. Ora mostra show_pitches all'utente.");
  }),
);

export const pitchUpdate = server.tool(
  {
    name: "pitch_update",
    title: "Modifica un soggetto",
    description:
      "Modifica un pitch già salvato: passa solo i campi da cambiare (es. premise, cast, twist, beats = la scaletta a blocchi). beats e cast si passano sempre interi.",
    inputSchema: z.object({ storyId: z.string(), pitchId: z.string(), patch: PitchPatch }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  safe(async ({ storyId, pitchId, patch }) => {
    const p = await updatePitch(storyId, pitchId, patch, "director");
    return ok(`Aggiornato «${p.title}»: ${Object.keys(patch).join(", ")}.`);
  }),
);

export const pitchSelect = server.tool(
  {
    name: "pitch_select",
    title: "Scegli il soggetto",
    description:
      "Registra il pitch scelto (dall'utente o dal regista con autoGates) e porta la storia in fase 'scripting'. Le note dell'utente (mescolanze, modifiche) vanno in 'notes'.",
    inputSchema: z.object({
      storyId: z.string(),
      pitchId: z.string(),
      notes: z.string().optional().describe("Richieste di modifica o elementi da prendere da altri pitch"),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  safe(async ({ storyId, pitchId, notes }) => {
    const p = await selectPitch(storyId, pitchId, notes);
    return ok(`Scelto «${p.title}». Fase: scripting.${notes ? ` Note dell'utente: ${notes}` : ""}`);
  }),
);
