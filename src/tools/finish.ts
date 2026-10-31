import { z } from "zod";
import { budgetStatus } from "../budget.js";
import { exportCbz, exportPdf } from "../export.js";
import { renderStory } from "../render.js";
import { server } from "../studio.js";
import { addLog, updateStory } from "../store.js";
import { ok, okJson, safe } from "./util.js";

export const pagesRender = server.tool(
  {
    name: "pages_render",
    title: "Componi le tavole",
    description:
      "Compone le tavole: immagini nei loro slot, bordi e lettering (nuvolette, didascalie, effetti sonori) disegnato via codice. Le vignette mancanti usano il thumbnail o un segnaposto. Poi guarda il risultato con image_view(page) o show_reader.",
    inputSchema: z.object({
      storyId: z.string(),
      pages: z.array(z.number().int()).optional(),
      lettering: z.boolean().default(true),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  safe(async ({ storyId, pages, lettering }) => {
    const res = await renderStory(storyId, pages, { lettering });
    await updateStory(storyId, (s) => {
      if (s.phase === "production" && s.panels.every((p) => p.status === "approved")) s.phase = "lettering";
      addLog(s, "letterer", `Tavole composte: ${res.map((r) => r.page).join(", ")}`);
    });
    return okJson(`Composte ${res.length} tavole.`, res);
  }),
);

export const storyExport = server.tool(
  {
    name: "story_export",
    title: "Esporta il fumetto",
    description: "Esporta la storia in PDF (con copertina) o CBZ (lettori di fumetti). Ricompone le tavole prima di esportare.",
    inputSchema: z.object({
      storyId: z.string(),
      format: z.enum(["pdf", "cbz"]).default("pdf"),
      cover: z.boolean().default(true),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  safe(async ({ storyId, format, cover }) => {
    const res = format === "pdf" ? await exportPdf(storyId, { cover }) : await exportCbz(storyId);
    await updateStory(storyId, (s) => {
      s.phase = "done";
      addLog(s, "letterer", `Esportato ${format.toUpperCase()}: ${res.file}`);
    });
    return ok(`Esportato ${format.toUpperCase()}: ${res.absolutePath} (${res.pages} tavole, ${(res.bytes / 1024 / 1024).toFixed(1)} MB)`);
  }),
);

export const budget = server.tool(
  {
    name: "budget_status",
    title: "Budget",
    description: "Spesa per le API d'immagine: limite, speso, rimanente, per modello e per storia.",
    inputSchema: z.object({}),
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  safe(async () => okJson("Budget immagini (USD)", await budgetStatus())),
);
