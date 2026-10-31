import fs from "node:fs/promises";
import { Hono } from "hono";
import sharp from "sharp";
import { publish } from "../bus.js";
import { listLibrary, loadLibraryTemplate, publishToLibrary, TemplateKind, templateFile, updateFromTemplate, useTemplate, z } from "../core.js";
import { body, HttpError } from "../http.js";

/** Libreria dei template comune a tutti i progetti. */

export const library = new Hono();

library.get("/", async (c) => {
  const kind = c.req.query("kind");
  return c.json(await listLibrary(kind ? TemplateKind.parse(kind) : undefined));
});

library.get("/:tid", async (c) => c.json(await loadLibraryTemplate(c.req.param("tid"))));

library.get("/:tid/image", async (c) => {
  const rel = c.req.query("file");
  if (!rel) throw new HttpError(400, "Manca il parametro file");
  const max = Math.min(2048, Math.max(128, Number(c.req.query("max") ?? 512)));
  const buf = await sharp(await fs.readFile(templateFile(c.req.param("tid"), rel)))
    .resize({ width: max, height: max, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 80 })
    .toBuffer();
  return c.body(new Uint8Array(buf), 200, { "content-type": "image/jpeg", "cache-control": "private, max-age=31536000, immutable" });
});

library.post("/publish", async (c) => {
  const { storyId, kind, entityId, name } = await body(
    c,
    z.object({ storyId: z.string(), kind: TemplateKind, entityId: z.string().optional(), name: z.string().optional() }),
  );
  const t = await publishToLibrary(storyId, kind, entityId, name);
  publish({ type: "story", storyId });
  return c.json(t);
});

library.post("/:tid/use", async (c) => {
  const { storyId } = await body(c, z.object({ storyId: z.string() }));
  const r = await useTemplate(storyId, c.req.param("tid"));
  publish({ type: "story", storyId });
  return c.json(r);
});

library.post("/update", async (c) => {
  const { storyId, kind, entityId } = await body(c, z.object({ storyId: z.string(), kind: TemplateKind, entityId: z.string().optional() }));
  const r = await updateFromTemplate(storyId, kind, entityId);
  publish({ type: "story", storyId });
  return c.json(r);
});
