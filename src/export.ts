import { zipSync } from "fflate";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { centeredTextPath, fontFor, wrapText } from "./lettering.js";
import { approvedImage, selectedVersion } from "./prompts.js";
import { renderStory } from "./render.js";
import { loadStory, readStoryFile, slugify, storyFile, writeStoryFile } from "./store.js";

/** Esportazione della storia finita in PDF e CBZ (archivio fumetti). */

async function pageJpegs(storyId: string, rerender: boolean): Promise<Buffer[]> {
  if (rerender) await renderStory(storyId);
  const story = await loadStory(storyId);
  const out: Buffer[] = [];
  for (const p of [...story.pages].sort((a, b) => a.number - b.number)) {
    if (!p.rendered) continue;
    const png = await readStoryFile(storyId, p.rendered);
    out.push(await sharp(png).jpeg({ quality: 88, mozjpeg: true }).toBuffer());
  }
  return out;
}

/**
 * Copertina: l'immagine più importante della storia (la vignetta con lo slot
 * più grande, di solito una splash) a tutta pagina, titolo in Bangers e logline.
 */
export async function renderCover(storyId: string): Promise<Buffer> {
  const story = await loadStory(storyId);
  const W = story.pageFormat.width;
  const H = story.pageFormat.height;
  // copertina disegnata o caricata: a tutta pagina, con il titolo solo se non c'è già
  const chosen = approvedImage(story.cover);
  if (chosen && (chosen.lettering === "model" || chosen.engine === "upload")) {
    return sharp(await readStoryFile(storyId, chosen.file)).resize(W, H, { fit: "cover", position: "attention" }).jpeg({ quality: 90 }).toBuffer();
  }
  let keyFile: string | undefined;
  let best = 0;
  for (const page of story.pages) {
    for (const p of story.panels.filter((x) => x.page === page.number)) {
      const slot = page.slots[p.id];
      const v = selectedVersion(p);
      if (slot && v && slot.w * slot.h > best) {
        best = slot.w * slot.h;
        keyFile = v.file;
      }
    }
  }
  keyFile ??= story.pages.find((p) => p.rendered)?.rendered;
  if (chosen) keyFile = chosen.file;
  const base = keyFile
    ? await sharp(await readStoryFile(storyId, keyFile)).resize(W, H, { fit: "cover", position: "attention" }).toBuffer()
    : await sharp({ create: { width: W, height: H, channels: 3, background: "#1c1917" } }).png().toBuffer();
  let size = 150;
  while (size > 60 && centeredTextPath("sfx", story.title, size, 0, 0).width > W * 0.88) size -= 6;
  const title = centeredTextPath("sfx", story.title, size, W / 2, 140 + size);
  const logline = story.pitches.find((p) => p.id === story.selectedPitchId)?.logline ?? "";
  const subSize = 40;
  const lines = logline ? wrapText(fontFor("dialogue"), logline, subSize, W * 0.8).slice(0, 4) : [];
  const subPaths = lines.map((l, i) => centeredTextPath("dialogue", l, subSize, W / 2, 200 + size + 70 + i * subSize * 1.3).d).join("");
  const bandH = 260 + size + lines.length * subSize * 1.3;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#000" stop-opacity="0.85"/><stop offset="0.7" stop-color="#000" stop-opacity="0.55"/><stop offset="1" stop-color="#000" stop-opacity="0"/>
    </linearGradient></defs>
    <rect width="${W}" height="${bandH}" fill="url(#g)"/>
    <path d="${title.d}" fill="#ffd400" stroke="#111" stroke-width="${(size * 0.06).toFixed(1)}" paint-order="stroke" stroke-linejoin="round"/>
    <path d="${subPaths}" fill="#fff"/>
    <rect x="18" y="18" width="${W - 36}" height="${H - 36}" fill="none" stroke="#111" stroke-width="10"/>
  </svg>`;
  return sharp(base).composite([{ input: Buffer.from(svg), left: 0, top: 0 }]).jpeg({ quality: 90 }).toBuffer();
}

export async function exportPdf(storyId: string, opts: { rerender?: boolean; cover?: boolean } = {}) {
  const pages = await pageJpegs(storyId, opts.rerender ?? true);
  if (pages.length === 0) throw new Error("Nessuna tavola da esportare: prima scrivi la sceneggiatura e genera le vignette");
  const story = await loadStory(storyId);
  const pdf = await PDFDocument.create();
  pdf.setTitle(story.title);
  pdf.setSubject(story.synopsis.slice(0, 500) || story.request);
  pdf.setCreator("Comic Studio MCP");
  const widthPt = 6.625 * 72;
  const heightPt = (widthPt * story.pageFormat.height) / story.pageFormat.width;

  if (opts.cover ?? true) {
    const coverJpg = await renderCover(storyId);
    const img = await pdf.embedJpg(coverJpg);
    const cover = pdf.addPage([widthPt, heightPt]);
    cover.drawImage(img, { x: 0, y: 0, width: widthPt, height: heightPt });
  }

  for (const jpg of pages) {
    const img = await pdf.embedJpg(jpg);
    const page = pdf.addPage([widthPt, heightPt]);
    page.drawImage(img, { x: 0, y: 0, width: widthPt, height: heightPt });
  }
  const bytes = await pdf.save();
  const rel = `exports/${slugify(story.title)}.pdf`;
  await writeStoryFile(storyId, rel, Buffer.from(bytes));
  return { file: rel, absolutePath: storyFile(storyId, rel), pages: pages.length, bytes: bytes.length };
}

export async function exportCbz(storyId: string, opts: { rerender?: boolean } = {}) {
  const pages = await pageJpegs(storyId, opts.rerender ?? true);
  if (pages.length === 0) throw new Error("Nessuna tavola da esportare");
  const story = await loadStory(storyId);
  const files: Record<string, Uint8Array> = {};
  pages.forEach((p, i) => {
    files[`${String(i + 1).padStart(3, "0")}.jpg`] = new Uint8Array(p);
  });
  const esc = (s: string) => s.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]!);
  files["ComicInfo.xml"] = new TextEncoder().encode(
    `<?xml version="1.0" encoding="utf-8"?>\n<ComicInfo><Title>${esc(story.title)}</Title><Summary>${esc(story.synopsis || story.request)}</Summary><PageCount>${pages.length}</PageCount><LanguageISO>${story.language}</LanguageISO><Manga>${story.readingDirection === "rtl" ? "YesAndRightToLeft" : "No"}</Manga></ComicInfo>`,
  );
  const zip = zipSync(files, { level: 0 });
  const rel = `exports/${slugify(story.title)}.cbz`;
  await writeStoryFile(storyId, rel, Buffer.from(zip));
  return { file: rel, absolutePath: storyFile(storyId, rel), pages: pages.length, bytes: zip.length };
}
