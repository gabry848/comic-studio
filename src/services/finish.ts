import { exportCbz, exportPdf } from "../export.js";
import { renderStory } from "../render.js";
import { addLog, updateStory } from "../store.js";

/** Composizione delle tavole ed export, con il relativo cambio di fase. */

export async function renderPages(storyId: string, { pages, lettering = true }: { pages?: number[]; lettering?: boolean } = {}) {
  const res = await renderStory(storyId, pages, { lettering });
  await updateStory(storyId, (s) => {
    if (s.phase === "production" && s.panels.every((p) => p.status === "approved")) s.phase = "lettering";
    addLog(s, "letterer", `Tavole composte: ${res.map((r) => r.page).join(", ")}`);
  });
  return res;
}

export async function exportStory(storyId: string, { format = "pdf", cover = true }: { format?: "pdf" | "cbz"; cover?: boolean } = {}) {
  const res = format === "pdf" ? await exportPdf(storyId, { cover }) : await exportCbz(storyId);
  await updateStory(storyId, (s) => {
    s.phase = "done";
    addLog(s, "letterer", `Esportato ${format.toUpperCase()}: ${res.file}`);
  });
  return res;
}
