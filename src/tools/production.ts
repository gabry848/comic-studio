import { z } from "zod";
import { getConfig, type EngineId, type Quality } from "../config.js";
import { imageForModel } from "../images.js";
import { cancelStoryJobs, enqueue, waitForIdle } from "../jobs.js";
import { getTemplate, layoutStory, panelsOfPage, TEMPLATES } from "../layout.js";
import { selectedVersion, usableImage } from "../prompts.js";
import { Anchor, Balloon, PanelCharacter, ScriptPageInput, SizeClass, type Story } from "../schemas.js";
import { productionSummary } from "../snapshot.js";
import { server } from "../studio.js";
import { addLog, loadStory, newId, updateStory } from "../store.js";
import { fail, ok, okJson, safe } from "./util.js";

const EngineEnum = z.enum(["openai", "comfyui", "drawthings", "mock"]);
const QualityEnum = z.enum(["low", "medium", "high", "xhigh", "max"]);
const LetteringEnum = z
  .enum(["model", "code"])
  .describe("model = nuvolette e testi disegnati dal modello dentro la vignetta (default); code = aggiunti dopo via codice");

function validateRefs(s: Story): string[] {
  const warnings: string[] = [];
  const charIds = new Set(s.characters.map((c) => c.id));
  const locIds = new Set(s.locations.map((l) => l.id));
  for (const p of s.panels) {
    for (const c of p.characters) if (!charIds.has(c.characterId)) warnings.push(`p${p.page}.${p.index}: personaggio sconosciuto '${c.characterId}'`);
    if (p.locationId && !locIds.has(p.locationId)) warnings.push(`p${p.page}.${p.index}: luogo sconosciuto '${p.locationId}'`);
    for (const b of p.balloons) {
      if (b.speakerId && !charIds.has(b.speakerId)) warnings.push(`p${p.page}.${p.index}: parlante sconosciuto '${b.speakerId}'`);
      if (b.text.length > 160) warnings.push(`p${p.page}.${p.index}: nuvoletta lunga (${b.text.length} caratteri), meglio dividerla`);
    }
    if (p.balloons.length > 4) warnings.push(`p${p.page}.${p.index}: ${p.balloons.length} nuvolette sono troppe per una vignetta`);
  }
  return warnings;
}

export const scriptSave = server.tool(
  {
    name: "script_save",
    title: "Salva la sceneggiatura",
    description:
      "Salva la sceneggiatura vignetta per vignetta, tavola per tavola. mode='replace' sostituisce tutto; 'append' aggiunge tavole in coda; 'pages' sostituisce solo le tavole a partire da startPage. Calcola subito l'impaginazione (template e formato di ogni vignetta). Usa gli id di personaggi e luoghi creati con cast_upsert.",
    inputSchema: z.object({
      storyId: z.string(),
      pages: z.array(ScriptPageInput).min(1).max(40),
      mode: z.enum(["replace", "append", "pages"]).default("replace"),
      startPage: z.number().int().min(1).optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
  },
  safe(async ({ storyId, pages, mode, startPage }) => {
    let layout: { page: number; templateId: string }[] = [];
    let warnings: string[] = [];
    await updateStory(storyId, (s) => {
      let first = 1;
      if (mode === "replace") {
        s.pages = [];
        s.panels = [];
      } else if (mode === "append") {
        first = (s.pages.at(-1)?.number ?? 0) + 1;
      } else {
        first = startPage ?? 1;
        const replaced = new Set(pages.map((_, i) => first + i));
        s.pages = s.pages.filter((p) => !replaced.has(p.number));
        s.panels = s.panels.filter((p) => !replaced.has(p.page));
      }
      pages.forEach((pg, i) => {
        const number = first + i;
        if (pg.templateId) {
          const t = getTemplate(pg.templateId);
          if (t.cells.length !== pg.panels.length) {
            throw new Error(`Tavola ${number}: il template ${t.id} ha ${t.cells.length} vignette ma ne hai scritte ${pg.panels.length}`);
          }
        }
        s.pages.push({ number, templateId: pg.templateId, slots: {}, useSheet: false });
        pg.panels.forEach((p, j) => {
          s.panels.push({
            id: newId("pnl"),
            page: number,
            index: j + 1,
            size: p.size ?? "normal",
            shot: p.shot ?? "",
            description: p.description,
            characters: (p.characters ?? []).map((c) => PanelCharacter.parse(c)),
            locationId: p.locationId,
            lighting: p.lighting ?? "",
            mood: p.mood ?? "",
            freeSpace: p.freeSpace,
            balloons: (p.balloons ?? []).map((b) => Balloon.parse(b)),
            continuity: p.continuity ?? true,
            extraPrompt: p.extraPrompt ?? "",
            status: "draft",
            versions: [],
          });
        });
      });
      s.pages.sort((a, b) => a.number - b.number);
      layout = layoutStory(s);
      warnings = validateRefs(s);
      s.phase = s.characters.some((c) => c.role !== "extra" && !c.sheet.approvedId) ? "design" : "storyboard";
      addLog(s, "screenwriter", `Sceneggiatura salvata: ${pages.length} tavole, ${pages.reduce((a, p) => a + p.panels.length, 0)} vignette`);
    });
    const story = await loadStory(storyId);
    const ids = story.pages.map((pg) => ({ page: pg.number, template: pg.templateId, panels: panelsOfPage(story, pg.number).map((p) => p.id) }));
    return ok(
      `Sceneggiatura salvata e impaginata.\n${JSON.stringify({ layout: ids }, null, 1)}${warnings.length ? `\nATTENZIONE:\n- ${warnings.join("\n- ")}` : ""}`,
    );
  }),
);

export const panelUpdate = server.tool(
  {
    name: "panel_update",
    title: "Modifica una vignetta",
    description:
      "Modifica una vignetta: descrizione, inquadratura, personaggi, nuvolette, peso (size), zona libera, versione selezionata. Se cambi size la tavola viene reimpaginata. Non rigenera l'immagine: per quello usa panel_regenerate.",
    inputSchema: z.object({
      storyId: z.string(),
      panelId: z.string(),
      size: SizeClass.optional(),
      shot: z.string().optional(),
      description: z.string().optional(),
      characters: z.array(PanelCharacter).optional(),
      locationId: z.string().optional(),
      lighting: z.string().optional(),
      mood: z.string().optional(),
      freeSpace: Anchor.optional(),
      balloons: z.array(Balloon).optional(),
      extraPrompt: z.string().optional(),
      continuity: z.boolean().optional(),
      selectedVersionId: z.string().optional().describe("Torna a una versione precedente dell'immagine"),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  safe(async ({ storyId, panelId, ...patch }) => {
    let bakedNote = "";
    await updateStory(storyId, (s) => {
      const p = s.panels.find((p) => p.id === panelId);
      if (!p) throw new Error(`Vignetta ${panelId} non trovata`);
      if (patch.selectedVersionId && !p.versions.some((v) => v.id === patch.selectedVersionId)) {
        throw new Error(`Versione ${patch.selectedVersionId} non trovata`);
      }
      const resize = patch.size && patch.size !== p.size;
      for (const [k, v] of Object.entries(patch)) if (v !== undefined) (p as Record<string, unknown>)[k] = v;
      if (resize) {
        const page = s.pages.find((pg) => pg.number === p.page);
        if (page) page.templateId = undefined;
        layoutStory(s);
      }
      addLog(s, "director", `Modificata vignetta p${p.page}.${p.index}: ${Object.keys(patch).filter((k) => (patch as Record<string, unknown>)[k] !== undefined).join(", ")}`);
      const v = p.versions.find((x) => x.id === p.selectedVersionId) ?? p.versions.at(-1);
      if (patch.balloons && v?.lettering === "model") {
        bakedNote =
          " ATTENZIONE: in questa vignetta le nuvolette sono disegnate nell'immagine: per vedere il nuovo testo rigenerala con panel_regenerate (oppure lettering='code' per sovrapporle via codice).";
      }
    });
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
  safe(async ({ panels }) =>
    okJson(
      "Template disponibili (celle in ordine di lettura)",
      TEMPLATES.filter((t) => !panels || t.cells.length === panels).map((t) => ({
        id: t.id,
        panels: t.cells.length,
        sizes: t.cells.map((c) => c.size),
        description: t.description,
      })),
    ),
  ),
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
    const { result } = await updateStory(storyId, (s) => {
      if (page !== undefined) {
        const pg = s.pages.find((p) => p.number === page);
        if (!pg) throw new Error(`Tavola ${page} non trovata`);
        if (templateId) {
          const t = getTemplate(templateId);
          const n = panelsOfPage(s, page).length;
          if (t.cells.length !== n) throw new Error(`Il template ${templateId} ha ${t.cells.length} vignette, la tavola ne ha ${n}`);
        }
        pg.templateId = templateId;
      }
      return layoutStory(s);
    });
    return okJson("Impaginazione aggiornata. Nota: le vignette già generate in un formato diverso verranno ritagliate; rigenerale se serve.", result);
  }),
);

async function queuePanels(
  storyId: string,
  panelIds: string[] | undefined,
  pages: number[] | undefined,
  opts: { onlyMissing: boolean; kind: "panel" | "thumb"; engine?: EngineId; quality?: Quality; model?: string; lettering?: "model" | "code" },
) {
  const cfg = getConfig();
  const engine = opts.engine ?? cfg.engine;
  const quality = opts.quality ?? (opts.kind === "thumb" ? cfg.thumbQuality : cfg.defaultQuality);
  const queued: string[] = [];
  const warnings: string[] = [];
  await updateStory(storyId, (s) => {
    let targets = s.panels;
    if (panelIds?.length) targets = targets.filter((p) => panelIds.includes(p.id));
    if (pages?.length) targets = targets.filter((p) => pages.includes(p.page));
    if (opts.onlyMissing) {
      targets = targets.filter((p) => (opts.kind === "thumb" ? !p.thumb : p.versions.length === 0 || p.status === "failed"));
    }
    if (opts.kind === "panel") {
      const missingSheets = s.characters.filter((c) => c.role !== "extra" && !usableImage(c.sheet));
      if (missingSheets.length) warnings.push(`Senza model sheet: ${missingSheets.map((c) => c.name).join(", ")} → coerenza a rischio`);
      const unapproved = s.characters.filter((c) => c.role !== "extra" && usableImage(c.sheet) && !c.sheet.approvedId);
      if (unapproved.length) warnings.push(`Model sheet non approvate (uso la prima proposta): ${unapproved.map((c) => c.name).join(", ")}`);
    }
    const ordered = [...targets].sort((a, b) => a.page - b.page || a.index - b.index);
    for (const p of ordered) {
      if (opts.kind === "panel") p.status = "queued";
      enqueue({ storyId, kind: opts.kind, targetId: p.id, engine, quality, model: opts.model, lettering: opts.lettering });
      queued.push(p.id);
    }
    if (opts.kind === "panel" && queued.length) s.phase = "production";
    if (queued.length) addLog(s, "director", `${opts.kind === "thumb" ? "Thumbnail" : "Vignette"} in coda: ${queued.length} (${engine}, ${quality})`);
  });
  return { queued, warnings, engine, quality };
}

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
  safe(async ({ storyId, pages, panelIds, engine, onlyMissing }) => {
    const r = await queuePanels(storyId, panelIds, pages, { onlyMissing, kind: "thumb", engine });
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
  safe(async ({ storyId, pages, panelIds, onlyMissing, engine, quality, model, lettering }) => {
    const r = await queuePanels(storyId, panelIds, pages, { onlyMissing, kind: "panel", engine, quality, model, lettering });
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
  safe(async ({ storyId, waitSeconds }) => {
    if (waitSeconds > 0) await waitForIdle(storyId, waitSeconds * 1000);
    const story = await loadStory(storyId);
    return okJson("Stato produzione", productionSummary(story));
  }),
);

export const productionCancel = server.tool(
  {
    name: "production_cancel",
    title: "Ferma la produzione",
    description: "Annulla i lavori ancora in coda per la storia (quelli già in corso terminano).",
    inputSchema: z.object({ storyId: z.string() }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  safe(async ({ storyId }) => ok(`Annullati ${await cancelStoryJobs(storyId)} lavori.`)),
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
  safe(async ({ storyId, panelId, fix, quality, engine, model, lettering }) => {
    const cfg = getConfig();
    await updateStory(storyId, (s) => {
      const p = s.panels.find((p) => p.id === panelId);
      if (!p) throw new Error(`Vignetta ${panelId} non trovata`);
      if (fix) p.extraPrompt = [p.extraPrompt, `Correction: ${fix}`].filter(Boolean).join(" ");
      p.status = "queued";
      enqueue({ storyId, kind: "panel", targetId: p.id, engine: engine ?? cfg.engine, quality: quality ?? cfg.defaultQuality, model, lettering });
      addLog(s, "director", `Rigenero p${p.page}.${p.index}${fix ? `: ${fix}` : ""}`);
    });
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
  safe(async ({ storyId, panelId, ok: passed, notes, autoFix, fix }) => {
    const cfg = getConfig();
    let msg = "";
    await updateStory(storyId, (s) => {
      const p = s.panels.find((p) => p.id === panelId);
      if (!p) throw new Error(`Vignetta ${panelId} non trovata`);
      const attempt = (p.qa?.attempt ?? 0) + 1;
      p.qa = { ok: passed, notes, at: new Date().toISOString(), attempt };
      if (passed) {
        p.status = "approved";
        msg = `p${p.page}.${p.index} approvata.`;
      } else if (autoFix && attempt < 3) {
        if (fix) p.extraPrompt = [p.extraPrompt, `Correction: ${fix}`].filter(Boolean).join(" ");
        p.status = "queued";
        enqueue({ storyId, kind: "panel", targetId: p.id, engine: cfg.engine, quality: cfg.defaultQuality });
        msg = `p${p.page}.${p.index} rimessa in coda (tentativo ${attempt + 1}).`;
      } else {
        p.status = "review";
        msg = `p${p.page}.${p.index} non approvata dopo ${attempt} controlli: decide l'utente.`;
      }
      addLog(s, "panel-qa", `${msg} ${notes}`);
    });
    // panel_review rimette in coda dentro updateStory: lo stato qa va mantenuto anche dopo la rigenerazione
    return ok(msg);
  }),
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
  safe(async ({ storyId, panelId, characterId, locationId, page, imageId, maxSide }) => {
    const s = await loadStory(storyId);
    let file: string | undefined;
    let label = "";
    if (panelId) {
      const p = s.panels.find((p) => p.id === panelId);
      if (!p) return fail(`Vignetta ${panelId} non trovata`);
      const v = imageId ? p.versions.find((v) => v.id === imageId) : selectedVersion(p);
      file = v?.file ?? p.thumb?.file;
      const balloonsText = p.balloons
        .map((b) => `${b.type}${b.speakerId ? ` di ${s.characters.find((c) => c.id === b.speakerId)?.name ?? b.speakerId}` : ""}: «${b.text}»`)
        .join(" | ");
      label = `Vignetta p${p.page}.${p.index} (${p.status}${v ? "" : ", thumbnail"}). Sceneggiatura: ${p.description}${
        v?.lettering === "model" && balloonsText ? `\nTESTO DISEGNATO NELL'IMMAGINE (da verificare parola per parola): ${balloonsText}` : ""
      }`;
    } else if (characterId) {
      const c = s.characters.find((c) => c.id === characterId);
      if (!c) return fail(`Personaggio ${characterId} non trovato`);
      const v = imageId ? c.sheet.candidates.find((v) => v.id === imageId) : usableImage(c.sheet);
      file = v?.file;
      label = `Model sheet di ${c.name}${v ? ` (${v.id}${v.id === c.sheet.approvedId ? ", approvata" : ""})` : ""}`;
    } else if (locationId) {
      const l = s.locations.find((l) => l.id === locationId);
      if (!l) return fail(`Luogo ${locationId} non trovato`);
      const v = imageId ? l.image.candidates.find((v) => v.id === imageId) : usableImage(l.image);
      file = v?.file;
      label = `Luogo ${l.name}`;
    } else if (page !== undefined) {
      const pg = s.pages.find((p) => p.number === page);
      file = pg?.rendered ?? pg?.sheet?.file;
      label = `Tavola ${page}`;
    }
    if (!file) return fail("Nessuna immagine disponibile per questo elemento (ancora da generare?)");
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
  safe(async ({ storyId, page, lettering, quality, model, engine }) => {
    const cfg = getConfig();
    const s = await loadStory(storyId);
    if (!s.pages.some((p) => p.number === page)) return fail(`Tavola ${page} non trovata`);
    const eng = (engine ?? cfg.engine) as EngineId;
    const usedModel = model ?? (eng === "openai" ? cfg.openai.pageModel : undefined);
    enqueue({ storyId, kind: "page", targetId: String(page), engine: eng, quality, model: usedModel, lettering });
    return ok(`Tavola ${page} in coda come immagine unica (${eng}${usedModel ? ` ${usedModel}` : ""}, ${quality}, lettering ${lettering}).`);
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
    await updateStory(storyId, (s) => {
      const pg = s.pages.find((p) => p.number === page);
      if (!pg) throw new Error(`Tavola ${page} non trovata`);
      if (useSheet && !pg.sheet) throw new Error("Questa tavola non ha un'immagine intera: usa page_sheet_generate");
      pg.useSheet = useSheet;
    });
    return ok(`Tavola ${page}: ${useSheet ? "immagine intera" : "vignette singole"}.`);
  }),
);
