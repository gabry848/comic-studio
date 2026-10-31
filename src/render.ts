import sharp, { type OverlayOptions } from "sharp";
import { letterPanel } from "./lettering.js";
import { layoutStory, panelsOfPage } from "./layout.js";
import { selectedVersion } from "./prompts.js";
import type { Page, Story } from "./schemas.js";
import { readStoryFile, updateStory, writeStoryFile } from "./store.js";

/**
 * Composizione delle tavole: immagini delle vignette ritagliate nei loro
 * slot, bordi, e lettering sopra. Se una vignetta non ha ancora l'immagine
 * finale usa il thumbnail; se manca anche quello, un segnaposto con la
 * descrizione (utile come storyboard leggibile).
 */

function esc(s: string): string {
  return s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);
}

export interface RenderOptions {
  lettering?: boolean;
  /** usa i thumbnail quando manca la vignetta finale */
  allowThumbs?: boolean;
}

export async function renderPage(story: Story, page: Page, opts: RenderOptions = {}): Promise<Buffer> {
  const fmt = story.pageFormat;
  const lettering = opts.lettering ?? true;
  const composites: OverlayOptions[] = [];
  const svg: string[] = [];
  const panels = panelsOfPage(story, page.number);

  if (page.useSheet && page.sheet) {
    const sheet = await readStoryFile(story.id, page.sheet.file);
    composites.push({
      input: await sharp(sheet).resize(fmt.width, fmt.height, { fit: "cover" }).png().toBuffer(),
      left: 0,
      top: 0,
    });
  } else {
    for (const p of panels) {
      const slot = page.slots[p.id];
      if (!slot) continue;
      const v = selectedVersion(p) ?? (opts.allowThumbs !== false ? p.thumb : undefined);
      if (v) {
        const buf = await readStoryFile(story.id, v.file);
        composites.push({
          input: await sharp(buf).resize(slot.w, slot.h, { fit: "cover", position: "attention" }).png().toBuffer(),
          left: slot.x,
          top: slot.y,
        });
      } else {
        const words = p.description.split(/\s+/);
        const lines: string[] = [];
        let line = "";
        const maxChars = Math.max(18, Math.floor(slot.w / 16));
        for (const w of words) {
          if ((line + " " + w).length > maxChars) {
            lines.push(line);
            line = w;
          } else line = `${line} ${w}`.trim();
        }
        if (line) lines.push(line);
        svg.push(
          `<rect x="${slot.x}" y="${slot.y}" width="${slot.w}" height="${slot.h}" fill="#eceae4"/>`,
          `<text x="${slot.x + 16}" y="${slot.y + 34}" font-family="Helvetica, Arial, sans-serif" font-size="22" font-weight="bold" fill="#555">${esc(`${p.page}.${p.index} · ${p.shot || p.size}`)}</text>`,
          ...lines
            .slice(0, Math.floor((slot.h - 60) / 26))
            .map(
              (l, i) =>
                `<text x="${slot.x + 16}" y="${slot.y + 66 + i * 26}" font-family="Helvetica, Arial, sans-serif" font-size="20" fill="#666">${esc(l)}</text>`,
            ),
        );
      }
    }
    for (const p of panels) {
      const slot = page.slots[p.id];
      if (slot) svg.push(`<rect x="${slot.x}" y="${slot.y}" width="${slot.w}" height="${slot.h}" fill="none" stroke="#111" stroke-width="5"/>`);
    }
  }

  const sheetHasLettering =
    page.useSheet && page.sheet && (page.sheet.lettering === "model" || /Lettering:|LETTERING:/.test(page.sheet.prompt));
  if (lettering && !sheetHasLettering) {
    for (const p of panels) {
      const slot = page.slots[p.id];
      if (!slot || !p.balloons.length) continue;
      // se l'immagine selezionata ha già nuvolette e testi disegnati dal modello non li ridisegniamo
      if (!(page.useSheet && page.sheet) && selectedVersion(p)?.lettering === "model") continue;
      svg.push(letterPanel(story, p, slot));
    }
  }

  if (svg.length) {
    composites.push({
      input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${fmt.width}" height="${fmt.height}">${svg.join("\n")}</svg>`),
      left: 0,
      top: 0,
    });
  }

  return sharp({ create: { width: fmt.width, height: fmt.height, channels: 3, background: "#ffffff" } })
    .composite(composites)
    .png()
    .toBuffer();
}

/** Renderizza tutte le tavole (o quelle indicate) e aggiorna la Bibbia. */
export async function renderStory(storyId: string, pageNumbers?: number[], opts: RenderOptions = {}) {
  const { story } = await updateStory(storyId, (s) => {
    if (s.pages.some((p) => Object.keys(p.slots).length === 0)) layoutStory(s);
  });
  const results: { page: number; file: string }[] = [];
  for (const page of story.pages) {
    if (pageNumbers && !pageNumbers.includes(page.number)) continue;
    const png = await renderPage(story, page, opts);
    const file = `pages/${page.number}/page.png`;
    await writeStoryFile(storyId, file, png);
    results.push({ page: page.number, file });
  }
  await updateStory(storyId, (s) => {
    const now = new Date().toISOString();
    for (const r of results) {
      const p = s.pages.find((p) => p.number === r.page);
      if (p) {
        p.rendered = r.file;
        p.renderedAt = now;
      }
    }
  });
  return results;
}
