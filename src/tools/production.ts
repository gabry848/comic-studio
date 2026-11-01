import { z } from "zod";
import { imageForModel } from "../images.js";
import { EngineEnum, LetteringEnum, PanelPatch, QualityEnum, SceneInput, ScriptPageInput } from "../schemas.js";
import { resolveImage } from "../services/media.js";
import {
  cancelProduction,
  generatePageSheet,
  generateThumbnails,
  productionStatus as getProductionStatus,
  regeneratePanel,
  reviewPanel,
  startProduction,
  usePageSheet,
} from "../services/production.js";
import { applyLayout, listTemplates, saveScenes, saveScript, updatePanel } from "../services/script.js";
import { server } from "../studio.js";
import { ok, okJson, safe } from "./util.js";

export const scriptSave = server.tool(
  {
    name: "script_save",
    title: "Salva la sceneggiatura",
    description:
      "Salva la sceneggiatura vignetta per vignetta, tavola per tavola. mode='replace' sostituisce tutto; 'append' aggiunge tavole in coda; 'pages' sostituisce solo le tavole a partire da startPage. Calcola subito l'impaginazione (template e formato di ogni vignetta). Usa gli id di personaggi e luoghi creati con cast_upsert. Con scenes definisci giorno, ora e vestiti di ogni scena e collega le vignette con sceneId.",
    inputSchema: z.object({
      storyId: z.string(),
      scenes: z.array(SceneInput).optional().describe("Scene (giorno, ora, luogo, vestiti per personaggio, mappa con lati e direzioni): aggiunte o sostituite per id"),
      pages: z.array(ScriptPageInput).min(1).max(40),
      mode: z.enum(["replace", "append", "pages"]).default("replace"),
      startPage: z.number().int().min(1).optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
  },
  safe(async ({ storyId, ...input }) => {
    const { layout, warnings } = await saveScript(storyId, input);
    return ok(
      `Sceneggiatura salvata e impaginata.\n${JSON.stringify({ layout }, null, 1)}${warnings.length ? `\nATTENZIONE:\n- ${warnings.join("\n- ")}` : ""}`,
    );
  }),
);

export const scenesSave = server.tool(
  {
    name: "scenes_save",
    title: "Salva le scene",
    description:
      "Aggiunge o sostituisce scene per id (giorno della storia, momento della giornata, luogo, vestito di ogni personaggio, note di continuità, mappa con lati e direzioni) senza toccare la sceneggiatura. remove toglie scene. Collega le vignette alle scene con panel_update (sceneId). Restituisce i problemi di continuità trovati.",
    inputSchema: z.object({ storyId: z.string(), scenes: z.array(SceneInput).optional(), remove: z.array(z.string()).optional() }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  safe(async ({ storyId, ...input }) => {
    const { warnings } = await saveScenes(storyId, input);
    return ok(`Scene salvate.${warnings.length ? `\nCONTINUITÀ:\n- ${warnings.join("\n- ")}` : " Nessun problema di continuità."}`);
  }),
);

export const panelUpdate = server.tool(
  {
    name: "panel_update",
    title: "Modifica una vignetta",
    description:
      "Modifica una vignetta: descrizione, inquadratura, personaggi, nuvolette, peso (size), zona libera, versione selezionata. Se cambi size la tavola viene reimpaginata. Non rigenera l'immagine: per quello usa panel_regenerate.",
    inputSchema: PanelPatch.extend({ storyId: z.string(), panelId: z.string() }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  safe(async ({ storyId, panelId, ...patch }) => {
    const { bakedLettering } = await updatePanel(storyId, panelId, patch);
    const bakedNote = bakedLettering
      ? " ATTENZIONE: in questa vignetta le nuvolette sono disegnate nell'immagine: per vedere il nuovo testo rigenerala con panel_regenerate (oppure lettering='code' per sovrapporle via codice)."
      : "";
    return ok(`Vignetta aggiornata.${bakedNote}`);
  }),
);

export const layoutTemplates = server.tool(
  {
    name: "layout_templates",
    title: "Template di tavola",
    description: "Elenca i template di impaginazione disponibili (numero di vignette, pesi, uso consigliato).",
    inputSchema: z.object({ panels: z.number().int().min(1).max(9).optional().describe("Filtra per numero di vignette") }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  safe(async ({ panels }) => okJson("Template disponibili (celle in ordine di lettura)", listTemplates(panels))),
);

export const layoutApply = server.tool(
  {
    name: "layout_apply",
    title: "Applica impaginazione",
    description: "Imposta il template di una tavola (o ricalcola tutto in automatico se ometti templateId/page).",
    inputSchema: z.object({ storyId: z.string(), page: z.number().int().optional(), templateId: z.string().optional() }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  safe(async ({ storyId, page, templateId }) => {
    const result = await applyLayout(storyId, { page, templateId });
    return okJson("Impaginazione aggiornata. Nota: le vignette già generate in un formato diverso verranno ritagliate; rigenerale se serve.", result);
  }),
);

export const thumbnailsGenerate = server.tool(
  {
    name: "thumbnails_generate",
    title: "Genera i thumbnail",
    description:
      "Genera bozze veloci ed economiche (bassa qualità, senza riferimenti) delle vignette per verificare inquadrature e ritmo prima della produzione. Risponde subito; poi mostra show_storyboard.",
    inputSchema: z.object({
      storyId: z.string(),
      pages: z.array(z.number().int()).optional(),
      panelIds: z.array(z.string()).optional(),
      engine: EngineEnum.optional(),
      onlyMissing: z.boolean().default(true),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
  safe(async ({ storyId, ...opts }) => {
    const r = await generateThumbnails(storyId, opts);
    return ok(`Thumbnail in coda: ${r.queued.length} (${r.engine}, qualità ${r.quality}).`);
  }),
);

export const productionStart = server.tool(
  {
    name: "production_start",
    title: "Avvia la produzione",
    description:
      "Mette in coda la generazione definitiva delle vignette, ognuna con il suo pacchetto: prompt dettagliato + model sheet dei personaggi presenti + luogo + vignetta precedente per continuità. Di default il modello disegna anche nuvolette e testi dentro la vignetta (lettering='model'). Risponde subito. Di default genera solo le vignette senza immagine o fallite.",
    inputSchema: z.object({
      storyId: z.string(),
      pages: z.array(z.number().int()).optional(),
      panelIds: z.array(z.string()).optional(),
      onlyMissing: z.boolean().default(true),
      engine: EngineEnum.optional(),
      quality: QualityEnum.optional(),
      model: z.string().optional().describe("Es. gpt-image-2.5-sunburst per vignette speciali"),
      lettering: LetteringEnum.optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
  safe(async ({ storyId, ...opts }) => {
    const r = await startProduction(storyId, opts);
    if (!r.queued.length) return ok("Nessuna vignetta da generare (tutte hanno già un'immagine). Usa onlyMissing=false o panel_regenerate.");
    return ok(
      `Produzione avviata: ${r.queued.length} vignette in coda (${r.engine}, qualità ${r.quality}).${r.warnings.length ? `\nAvvisi: ${r.warnings.join("; ")}` : ""}\nMostra show_storyboard all'utente; poi controlla production_status e fai fare il QA delle vignette in 'review'.`,
    );
  }),
);

export const productionStatus = server.tool(
  {
    name: "production_status",
    title: "Stato della produzione",
    description:
      "Avanzamento: vignette per stato, lavori in coda, errori, costo. Con waitSeconds attende (max 120 s) che la coda si svuoti prima di rispondere.",
    inputSchema: z.object({ storyId: z.string(), waitSeconds: z.number().int().min(0).max(120).default(0) }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  safe(async ({ storyId, waitSeconds }) => okJson("Stato produzione", await getProductionStatus(storyId, waitSeconds))),
);

export const productionCancel = server.tool(
  {
    name: "production_cancel",
    title: "Ferma la produzione",
    description: "Annulla le vignette e le tavole ancora in coda per la storia (quelle già in corso terminano). Copertine, personaggi e vestiti in coda non vengono toccati.",
    inputSchema: z.object({ storyId: z.string() }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  safe(async ({ storyId }) => ok(`Annullati ${await cancelProduction(storyId)} lavori.`)),
);

export const panelRegenerate = server.tool(
  {
    name: "panel_regenerate",
    title: "Rigenera una vignetta",
    description:
      "Rigenera una vignetta (nuova versione, le precedenti restano). 'fix' viene aggiunto alle note del prompt: scrivi cosa correggere in modo concreto (es. 'la giacca di Lia deve essere rossa, non blu').",
    inputSchema: z.object({
      storyId: z.string(),
      panelId: z.string(),
      fix: z.string().optional(),
      quality: QualityEnum.optional(),
      engine: EngineEnum.optional(),
      model: z.string().optional(),
      lettering: LetteringEnum.optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
  safe(async ({ storyId, panelId, ...opts }) => {
    await regeneratePanel(storyId, panelId, opts);
    return ok("Vignetta in coda per la rigenerazione.");
  }),
);

export const panelReview = server.tool(
  {
    name: "panel_review",
    title: "Esito QA vignetta",
    description:
      "Registra l'esito del controllo qualità di una vignetta. ok=true la approva. ok=false con autoFix=true la rimette in coda con la correzione indicata (massimo 3 tentativi, poi resta in 'review' per l'utente).",
    inputSchema: z.object({
      storyId: z.string(),
      panelId: z.string(),
      ok: z.boolean(),
      notes: z.string().describe("Cosa va bene / cosa non corrisponde alla sceneggiatura"),
      autoFix: z.boolean().default(true),
      fix: z.string().optional().describe("Correzione concreta da aggiungere al prompt se ok=false"),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  safe(async ({ storyId, panelId, ...review }) => ok((await reviewPanel(storyId, panelId, review)).message)),
);

export const imageView = server.tool(
  {
    name: "image_view",
    title: "Guarda un'immagine",
    description:
      "Restituisce un'immagine della storia da guardare (per il QA visivo o per mostrarla all'utente): vignetta (versione selezionata o thumbnail), model sheet di un personaggio, luogo, tavola renderizzata o tavola intera generata.",
    inputSchema: z.object({
      storyId: z.string(),
      panelId: z.string().optional(),
      characterId: z.string().optional(),
      locationId: z.string().optional(),
      page: z.number().int().optional().describe("Tavola renderizzata (pages_render) o generata intera"),
      imageId: z.string().optional().describe("Versione/proposta specifica"),
      maxSide: z.number().int().min(256).max(2048).default(1024),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  safe(async ({ storyId, maxSide, ...target }) => {
    const { file, label } = await resolveImage(storyId, target);
    const img = await imageForModel(storyId, file, maxSide);
    return { content: [{ type: "text", text: label }, { type: "image", data: img.data, mimeType: img.mimeType }] };
  }),
);

export const pageSheetGenerate = server.tool(
  {
    name: "page_sheet_generate",
    title: "Genera una tavola intera",
    description:
      "SPERIMENTALE: genera l'intera tavola (tutte le vignette insieme) in un'unica immagine con il modello per le tavole (default gpt-image-2.5-sunburst). Utile per effetti tra vignette: personaggi che escono dai bordi, splash con inserti. lettering='model' (default) fa disegnare anche nuvolette e testi al modello; 'none' le aggiunge il nostro lettering via codice. La tavola generata sostituisce le vignette singole nel render (useSheet).",
    inputSchema: z.object({
      storyId: z.string(),
      page: z.number().int().min(1),
      lettering: z.enum(["none", "model"]).default("model"),
      quality: QualityEnum.default("high"),
      model: z.string().optional(),
      engine: EngineEnum.optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
  safe(async ({ storyId, ...opts }) => {
    const r = await generatePageSheet(storyId, opts);
    return ok(`Tavola ${opts.page} in coda come immagine unica (${r.engine}${r.model ? ` ${r.model}` : ""}, ${r.quality}, lettering ${r.lettering}).`);
  }),
);

export const pageSheetToggle = server.tool(
  {
    name: "page_sheet_use",
    title: "Usa tavola intera o vignette",
    description: "Sceglie se nel render di una tavola usare l'immagine intera generata (true) o le vignette singole (false).",
    inputSchema: z.object({ storyId: z.string(), page: z.number().int(), useSheet: z.boolean() }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  safe(async ({ storyId, page, useSheet }) => {
    await usePageSheet(storyId, page, useSheet);
    return ok(`Tavola ${page}: ${useSheet ? "immagine intera" : "vignette singole"}.`);
  }),
);
