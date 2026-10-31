import { z } from "zod";
import { previewDataUrl } from "../images.js";
import { productionSummary, storyForView } from "../snapshot.js";
import { server } from "../studio.js";
import { loadStory } from "../store.js";
import { fail } from "./util.js";

/**
 * Tool legati ai widget (MCP Apps). Restituiscono pochi dati strutturati:
 * il widget poi chiede la Bibbia completa con ui_snapshot e le immagini con
 * ui_image (tool visibili solo all'app, non al modello).
 */

const ViewOutput = z.object({
  storyId: z.string(),
  title: z.string(),
  phase: z.string(),
  page: z.number().optional(),
  summary: z.string(),
});

const csp = { resourceDomains: ["https://fonts.googleapis.com", "https://fonts.gstatic.com"] };

async function viewResult(storyId: string, summary: (s: Awaited<ReturnType<typeof loadStory>>) => string, page?: number) {
  const s = await loadStory(storyId);
  const data = { storyId: s.id, title: s.title, phase: s.phase, page, summary: summary(s) };
  return { content: [{ type: "text" as const, text: data.summary }], structuredContent: data };
}

export const showPitches = server.tool(
  {
    name: "show_pitches",
    title: "Mostra i soggetti",
    description:
      "Mostra all'utente il confronto dei pitch con punteggi e critica del Critico. L'utente sceglie dal widget (il messaggio arriverà in chat) o risponde a voce.",
    inputSchema: z.object({ storyId: z.string() }),
    outputSchema: ViewOutput,
    view: { name: "pitch-board", description: "Confronto dei soggetti con scelta", prefersBorder: false, csp },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async ({ storyId }) => {
    try {
      return await viewResult(storyId, (s) =>
        `Widget dei soggetti mostrato: ${s.pitches.length} pitch (${s.pitches.map((p) => `${p.id} «${p.title}»${p.review ? ` #${p.review.rank}` : ""}`).join(", ")}). Aspetta la scelta dell'utente.`,
      );
    } catch (e) {
      return fail((e as Error).message);
    }
  },
);

export const showCast = server.tool(
  {
    name: "show_cast",
    title: "Mostra cast e luoghi",
    description:
      "Mostra all'utente le model sheet dei personaggi e i luoghi, con approvazione e rigenerazione. Si aggiorna da solo mentre le immagini vengono generate.",
    inputSchema: z.object({ storyId: z.string() }),
    outputSchema: ViewOutput,
    view: { name: "cast-board", description: "Model sheet dei personaggi e luoghi", prefersBorder: false, csp },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async ({ storyId }) => {
    try {
      return await viewResult(storyId, (s) => {
        const pending = s.characters.filter((c) => c.role !== "extra" && !c.sheet.approvedId).map((c) => c.name);
        return `Widget del cast mostrato: ${s.characters.length} personaggi, ${s.locations.length} luoghi. ${pending.length ? `Da approvare: ${pending.join(", ")}.` : "Tutti approvati."}`;
      });
    } catch (e) {
      return fail((e as Error).message);
    }
  },
);

export const showStoryboard = server.tool(
  {
    name: "show_storyboard",
    title: "Mostra storyboard e produzione",
    description:
      "Mostra le tavole impaginate con lo stato di ogni vignetta (bozza, in coda, in generazione, da rivedere, approvata). Si aggiorna in tempo reale durante la produzione; l'utente può rigenerare o approvare le vignette.",
    inputSchema: z.object({ storyId: z.string(), page: z.number().int().optional() }),
    outputSchema: ViewOutput,
    view: { name: "storyboard", description: "Tavole impaginate e produzione in tempo reale", prefersBorder: false, csp },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async ({ storyId, page }) => {
    try {
      return await viewResult(
        storyId,
        (s) => {
          const p = productionSummary(s);
          return `Storyboard mostrato: ${s.pages.length} tavole, ${p.panels} vignette (approvate ${p.approved}, da rivedere ${p.review}, in coda ${p.queued + p.generating}, fallite ${p.failed}).`;
        },
        page,
      );
    } catch (e) {
      return fail((e as Error).message);
    }
  },
);

export const showReader = server.tool(
  {
    name: "show_reader",
    title: "Leggi il fumetto",
    description: "Apre il lettore del fumetto: sfoglia le tavole composte con il lettering ed esporta in PDF/CBZ. Prima chiama pages_render.",
    inputSchema: z.object({ storyId: z.string(), page: z.number().int().optional() }),
    outputSchema: ViewOutput,
    view: { name: "reader", description: "Lettore del fumetto finito", prefersBorder: false, csp },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async ({ storyId, page }) => {
    try {
      return await viewResult(
        storyId,
        (s) => `Lettore aperto su «${s.title}»: ${s.pages.filter((p) => p.rendered).length}/${s.pages.length} tavole composte.`,
        page,
      );
    } catch (e) {
      return fail((e as Error).message);
    }
  },
);

export const uiSnapshot = server.tool(
  {
    name: "ui_snapshot",
    title: "Dati per il widget",
    description: "Uso interno dei widget: Bibbia compatta della storia.",
    inputSchema: z.object({ storyId: z.string() }),
    outputSchema: z.object({ story: z.record(z.string(), z.unknown()) }),
    visibility: "app",
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async ({ storyId }) => {
    try {
      const story = storyForView(await loadStory(storyId)) as unknown as Record<string, unknown>;
      return { content: [{ type: "text", text: "ok" }], structuredContent: { story } };
    } catch (e) {
      return fail((e as Error).message);
    }
  },
);

export const uiImage = server.tool(
  {
    name: "ui_image",
    title: "Immagine per il widget",
    description: "Uso interno dei widget: anteprima JPEG di un'immagine della storia come data URL.",
    inputSchema: z.object({
      storyId: z.string(),
      file: z.string(),
      maxSide: z.number().int().min(128).max(2048).default(512),
    }),
    outputSchema: z.object({ dataUrl: z.string() }),
    visibility: "app",
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async ({ storyId, file, maxSide }) => {
    try {
      const dataUrl = await previewDataUrl(storyId, file, maxSide);
      return { content: [{ type: "text", text: "ok" }], structuredContent: { dataUrl } };
    } catch (e) {
      return fail((e as Error).message);
    }
  },
);
