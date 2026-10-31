import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import type { RefImage } from "./engines/types.js";
import type { ImageVersion } from "./schemas.js";
import { newId, readStoryFile, storyFile, writeStoryFile } from "./store.js";

/** Utilità immagini: salvataggio versioni, riferimenti compressi, anteprime. */

export async function saveImageVersion(
  storyId: string,
  dir: string,
  data: Buffer,
  meta: Omit<ImageVersion, "id" | "file" | "createdAt" | "width" | "height">,
): Promise<ImageVersion> {
  const id = newId("img");
  const png = await sharp(data).png().toBuffer();
  const info = await sharp(png).metadata();
  const file = `${dir}/${id}.png`;
  await writeStoryFile(storyId, file, png);
  return {
    ...meta,
    id,
    file,
    width: info.width ?? 0,
    height: info.height ?? 0,
    createdAt: new Date().toISOString(),
  };
}

/** Carica un'immagine della storia come riferimento compresso (lato lungo ≤ 1024). */
export async function loadRef(storyId: string, file: string, label: string, maxSide = 1024): Promise<RefImage> {
  return refFromBuffer(await readStoryFile(storyId, file), label, maxSide);
}

/** Riferimento compresso da un'immagine qualsiasi (es. file di un progetto). */
export async function refFromBuffer(buf: Buffer, label: string, maxSide = 1024): Promise<RefImage> {
  const data = await sharp(buf)
    .resize({ width: maxSide, height: maxSide, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 90 })
    .toBuffer();
  return { label, data, mime: "image/jpeg" };
}

/** Anteprima JPEG ridotta, con cache su disco: restituisce il percorso del file in cache. */
export async function previewFile(storyId: string, file: string, maxSide = 512): Promise<string> {
  return cachedPreview(storyFile(storyId, file), storyFile(storyId, `cache/${maxSide}/${file.replace(/[\\/]/g, "__")}.jpg`), maxSide);
}

/** Anteprima JPEG di `src` salvata in `cache`, rifatta solo se l'originale è più nuovo. */
export async function cachedPreview(src: string, cache: string, maxSide: number): Promise<string> {
  const srcStat = await fs.stat(src);
  if (!existsSync(cache) || (await fs.stat(cache)).mtimeMs < srcStat.mtimeMs) {
    const buf = await sharp(src)
      .resize({ width: maxSide, height: maxSide, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();
    await fs.mkdir(path.dirname(cache), { recursive: true });
    await fs.writeFile(cache, buf);
  }
  return cache;
}

/** Le viste di una model sheet (vedi characterSheetPrompt): 4 pose in alto, 3 espressioni in basso. */
export const SHEET_VIEWS = ["front", "three-quarter", "side", "back", "neutral", "joyful", "angry"] as const;
export type SheetView = (typeof SHEET_VIEWS)[number];

/** Prima riga vuota (tutta sfondo) tra le pose e i primi piani: lì si divide la sheet. */
function sheetSplit(data: Buffer, info: { width: number; height: number; channels: number }, bg: number[]): number {
  const inked = (y: number) => {
    for (let x = 0; x < info.width; x += 3) {
      const i = (y * info.width + x) * info.channels;
      if (Math.abs(data[i]! - bg[0]!) + Math.abs(data[i + 1]! - bg[1]!) + Math.abs(data[i + 2]! - bg[2]!) > 45) return true;
    }
    return false;
  };
  for (let y = Math.round(info.height * 0.4); y < Math.round(info.height * 0.85); y++) if (!inked(y)) return y;
  return Math.round(info.height * 0.68);
}

/**
 * Una vista ritagliata dalla model sheet: la sua cella (colonna della fila in
 * alto o in basso), rifilata sullo sfondo e centrata nel rapporto `aspect`
 * (larghezza/altezza). Il risultato è in cache accanto alla storia.
 */
export async function sheetViewFile(storyId: string, file: string, view: SheetView, maxSide = 600, aspect = 0.62): Promise<string> {
  const index = SHEET_VIEWS.indexOf(view);
  const isHead = index >= 4;
  const ratio = isHead ? 1 : aspect;
  const src = storyFile(storyId, file);
  const cache = storyFile(storyId, `cache/view-${view}-${maxSide}-${ratio}/${file.replace(/[\\/]/g, "__")}.jpg`);
  const srcStat = await fs.stat(src);
  if (existsSync(cache) && (await fs.stat(cache)).mtimeMs >= srcStat.mtimeMs) return cache;

  const { data, info } = await sharp(src).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (2 * info.width + 2) * info.channels;
  const bg = [data[at]!, data[at + 1]!, data[at + 2]!];
  const background = { r: bg[0]!, g: bg[1]!, b: bg[2]! };
  const split = sheetSplit(data, info, bg);
  const cols = isHead ? 3 : 4;
  const col = isHead ? index - 4 : index;
  const left = Math.floor((info.width / cols) * col);
  const width = Math.floor(info.width / cols);
  const top = isHead ? split : 0;
  const height = isHead ? info.height - split : split;
  const cell = await sharp(src).extract({ left, top, width, height }).toBuffer();
  const fig = await sharp(cell).trim({ background, threshold: 18 }).toBuffer({ resolveWithObject: true });
  const w = fig.info.width;
  const h = fig.info.height;
  // margine attorno alla figura, poi allargata al rapporto voluto
  let H = Math.round(h * (isHead ? 1.1 : 1.08));
  let W = Math.round(H * ratio);
  if (W < w * 1.08) {
    W = Math.round(w * 1.08);
    H = Math.round(W / ratio);
  }
  const padTop = Math.round((H - h) / 2);
  const padLeft = Math.round((W - w) / 2);
  const padded = await sharp(fig.data).extend({ top: padTop, bottom: H - h - padTop, left: padLeft, right: W - w - padLeft, background }).toBuffer();
  const out = await sharp(padded)
    .resize({ width: Math.round(maxSide * Math.min(1, ratio)), height: Math.round(maxSide / Math.max(1, ratio)), fit: "cover" })
    .jpeg({ quality: 85 })
    .toBuffer();
  await fs.mkdir(path.dirname(cache), { recursive: true });
  await fs.writeFile(cache, out);
  return cache;
}

/** Figura intera frontale (4:5), usata nelle schede dei personaggi. */
export function figureFile(storyId: string, file: string, maxSide = 600): Promise<string> {
  return sheetViewFile(storyId, file, "front", maxSide, 0.8);
}

/** Anteprima JPEG come data URL, con cache su disco. */
export async function previewDataUrl(storyId: string, file: string, maxSide = 512): Promise<string> {
  const buf = await fs.readFile(await previewFile(storyId, file, maxSide));
  return `data:image/jpeg;base64,${buf.toString("base64")}`;
}

/** Immagine per Claude (contenuto MCP di tipo image), ridotta per non pesare sul contesto. */
export async function imageForModel(storyId: string, file: string, maxSide = 1024): Promise<{ data: string; mimeType: string }> {
  const buf = await sharp(storyFile(storyId, file))
    .resize({ width: maxSide, height: maxSide, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 85 })
    .toBuffer();
  return { data: buf.toString("base64"), mimeType: "image/jpeg" };
}
