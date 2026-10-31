import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { budgetStatus } from "../budget.js";
import { getConfig } from "../config.js";
import { ENGINE_IDS, getEngine } from "../engines/index.js";
import { Phase, Pitch, PitchReview, Preferences, Style } from "../schemas.js";
import { storyForModel, type Section } from "../snapshot.js";
import { server } from "../studio.js";
import { addLog, createStory, listStories, loadStory, newId, updateStory } from "../store.js";
import { fail, ok, okJson, safe } from "./util.js";

const ROLES = [
  "director",
  "pitch-writer",
  "pitch-critic",
  "screenwriter",
  "page-director",
  "character-designer",
  "panel-qa",
] as const;

export const studioStatus = server.tool(
  {
    name: "studio_status",
    title: "Stato dello studio",
    description:
      "Stato dello studio: motori immagine disponibili, budget speso/rimanente, storie esistenti. Usalo all'inizio di ogni sessione.",
    inputSchema: z.object({ checkEngines: z.boolean().default(true).describe("Verifica la raggiungibilità dei motori") }),
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  safe(async ({ checkEngines }) => {
    const cfg = getConfig();
    const engines: Record<string, unknown> = {};
    if (checkEngines) {
      for (const id of ENGINE_IDS) {
        const e = getEngine(id);
        engines[id] = { ...(await e.health()), supportsRefs: e.supportsRefs, default: id === cfg.engine };
      }
    }
    return okJson("Stato di Comic Studio", {
      defaultEngine: cfg.engine,
      models: { panels: cfg.openai.model, pageSheets: cfg.openai.pageModel },
      defaultQuality: cfg.defaultQuality,
      engines,
      budget: await budgetStatus(),
      dataDir: cfg.dataDir,
      stories: (await listStories()).slice(0, 15),
    });
  }),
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
  safe(async ({ role }) => {
    const dirName = role === "director" ? "comic-director" : role;
    const file = path.join(getConfig().skillsDir, dirName, "SKILL.md");
    const text = await fs.readFile(file, "utf8");
    return ok(text.replace(/^---[\s\S]*?---\s*/, ""));
  }),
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
  safe(async ({ storyId, actor, note, preferences, ...patch }) => {
    const { story } = await updateStory(storyId, (s) => {
      if (patch.title) s.title = patch.title;
      if (patch.phase) s.phase = patch.phase;
      if (patch.synopsis !== undefined) s.synopsis = patch.synopsis;
      if (patch.style) s.style = patch.style;
      if (patch.readingDirection) s.readingDirection = patch.readingDirection;
      if (preferences) s.preferences = { ...s.preferences, ...preferences };
      addLog(s, actor, note ?? `Aggiornati: ${Object.keys(patch).concat(preferences ? ["preferences"] : []).join(", ")}`);
    });
    return ok(`Storia aggiornata (fase: ${story.phase}).`);
  }),
);

const PitchInput = Pitch.omit({ id: true, review: true });

export const pitchesAdd = server.tool(
  {
    name: "pitches_add",
    title: "Aggiungi soggetti",
    description: "Salva uno o più pitch (soggetti) scritti da un Soggettista. Ogni pitch riceve un id.",
    inputSchema: z.object({ storyId: z.string(), pitches: z.array(PitchInput).min(1).max(6) }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  safe(async ({ storyId, pitches }) => {
    const ids: string[] = [];
    await updateStory(storyId, (s) => {
      for (const p of pitches) {
        const id = newId("pitch");
        ids.push(id);
        s.pitches.push({ ...p, id });
      }
      addLog(s, pitches[0]?.author || "pitch-writer", `${pitches.length} pitch aggiunti`);
    });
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
      reviews: z.array(PitchReview.extend({ pitchId: z.string() })).min(1),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  safe(async ({ storyId, reviews }) => {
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
    if (missing.length) return fail(`Pitch non trovati: ${missing.join(", ")}`);
    return ok("Valutazioni salvate. Ora mostra show_pitches all'utente.");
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
    const { story } = await updateStory(storyId, (s) => {
      const p = s.pitches.find((p) => p.id === pitchId);
      if (!p) throw new Error(`Pitch ${pitchId} non trovato`);
      s.selectedPitchId = pitchId;
      if (s.title === "Nuova storia") s.title = p.title;
      s.phase = "scripting";
      addLog(s, "user", `Scelto il pitch «${p.title}»${notes ? `. Note: ${notes}` : ""}`);
    });
    const p = story.pitches.find((p) => p.id === pitchId)!;
    return ok(`Scelto «${p.title}». Fase: scripting.${notes ? ` Note dell'utente: ${notes}` : ""}`);
  }),
);
