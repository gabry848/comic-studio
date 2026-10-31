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
  const buf = await readStoryFile(storyId, file);
  const data = await sharp(buf)
    .resize({ width: maxSide, height: maxSide, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 90 })
    .toBuffer();
  return { label, data, mime: "image/jpeg" };
}

/** Anteprima JPEG ridotta, con cache su disco: restituisce il percorso del file in cache. */
export async function previewFile(storyId: string, file: string, maxSide = 512): Promise<string> {
  const src = storyFile(storyId, file);
  const cache = storyFile(storyId, `cache/${maxSide}/${file.replace(/[\\/]/g, "__")}.jpg`);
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
