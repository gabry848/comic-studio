import fs from "node:fs/promises";
import path from "node:path";
import { Hono } from "hono";
import { publish } from "../bus.js";
import {
  addStyleTest,
  trashStory,
  addUpload,
  setStoryCoverImage,
  applyLayout,
  approveDesign,
  approveStoryCover,
  approveStyleSample,
  cancelProduction,
  CharacterInput,
  EngineEnum,
  exportStory,
  generateDesign,
  generateOutfitImages,
  generateLocationViews,
  addLocationViewImage,
  LocationViewInput,
  orderLocationViews,
  outdatedOf,
  outdatedSummary,
  OutdatedTarget,
  acceptOutdated,
  regenerateOutdated,
  previewImpact,
  setLayout,
  removeLocationView,
  selectLocationViewImage,
  upsertLocationView,
  OutfitInput,
  removeOutfit,
  setDefaultOutfit,
  upsertOutfit,
  generatePageSheet,
  generateStyleSamples,
  generateThumbnails,
  jobSummary,
  PRODUCTION_JOBS,
  storySpend,
  LetteringEnum,
  loadStory,
  LocationInput,
  NarrativeStyle,
  PanelPatch,
  patchStory,
  Phase,
  Preferences,
  figureFile,
  previewFile,
  SHEET_VIEWS,
  sheetViewFile,
  type SheetView,
  stalePages,
  productionSummary,
  QualityEnum,
  regeneratePanel,
  removeCastMember,
  removeStyleTest,
  removeUpload,
  renderPages,
  reviewPanel,
  ScriptPageInput,
  SceneInput,
  saveScript,
  selectPitch,
  setNarrativeStyle,
  clearNarrativeStyle,
  startProduction,
  storyFile,
  Style,
  updatePanel,
  updateStyleTest,
  upsertCast,
  usePageSheet,
  useUploadAsSheet,
  z,
} from "../core.js";
import { body, HttpError } from "../http.js";
import { applyNarrativePreset, applyStylePreset, presetStyle } from "../presets.js";

/** Rotte REST di una storia: lettura, modifiche manuali, generazioni, export. */

export const stories = new Hono();

const changed = (storyId: string) => publish({ type: "story", storyId });
/** La copertina della storia si vede anche nelle pagine del progetto. */
const coverChanged = async (storyId: string) => {
  changed(storyId);
  const { projectId } = await loadStory(storyId);
  if (projectId) publish({ type: "project", projectId });
};
const Kind = z.enum(["character", "location"]);
const ImageOpts = { engine: EngineEnum.optional(), quality: QualityEnum.optional(), model: z.string().optional() };

stories.get("/:sid", async (c) => {
  const story = await loadStory(c.req.param("sid"));
  return c.json({
    story,
    jobs: jobSummary(story.id),
    // solo vignette e tavole: la pagina Produzione non deve contare copertine, vestiti o personaggi in coda
    productionJobs: jobSummary(story.id, PRODUCTION_JOBS),
    productionSpentUsd: await storySpend(story.id, PRODUCTION_JOBS),
    spentUsd: await storySpend(story.id),
    production: productionSummary(story),
    outdated: outdatedOf(story),
    stalePages: stalePages(story),
    exports: await listExports(story.id),
  });
});

// --- immagini da aggiornare

stories.get("/:sid/outdated", async (c) => c.json(outdatedSummary(await loadStory(c.req.param("sid")))));

stories.post("/:sid/outdated/accept", async (c) => {
  const { items } = await body(c, z.object({ items: z.array(OutdatedTarget).optional() }));
  const r = await acceptOutdated(c.req.param("sid"), items ?? "all");
  changed(c.req.param("sid"));
  return c.json(r);
});

stories.post("/:sid/outdated/regenerate", async (c) => {
  const { items } = await body(c, z.object({ items: z.array(OutdatedTarget).optional() }));
  const r = await regenerateOutdated(c.req.param("sid"), items);
  changed(c.req.param("sid"));
  return c.json(r);
});

/** Cosa diventerebbe da aggiornare con una modifica fatta dall'interfaccia (niente viene salvato). */
stories.post("/:sid/impact", async (c) => {
  const change = await body(
    c,
    z.discriminatedUnion("type", [
      z.object({ type: z.literal("style-preset"), presetId: z.string() }),
      z.object({ type: z.literal("approve"), kind: Kind, id: z.string(), imageId: z.string() }),
      z.object({ type: z.literal("layout"), page: z.number().int(), templateId: z.string().optional() }),
    ]),
  );
  const style = change.type === "style-preset" ? presetStyle(change.presetId) : undefined;
  return c.json(
    await previewImpact(c.req.param("sid"), (s) => {
      if (change.type === "style-preset") s.style = style;
      else if (change.type === "layout") setLayout(s, change);
      else {
        const asset = change.kind === "character" ? s.characters.find((x) => x.id === change.id)?.sheet : s.locations.find((x) => x.id === change.id)?.image;
        if (asset) asset.approvedId = change.imageId;
      }
    }),
  );
});

/** File già esportati (PDF, CBZ) nella cartella exports/ della storia, dal più recente. */
async function listExports(storyId: string) {
  const dir = storyFile(storyId, "exports");
  const names = await fs.readdir(dir).catch(() => [] as string[]);
  const out: { file: string; bytes: number; at: string }[] = [];
  for (const name of names) {
    if (!/\.(pdf|cbz)$/i.test(name)) continue;
    const st = await fs.stat(path.join(dir, name)).catch(() => undefined);
    if (st?.isFile()) out.push({ file: `exports/${name}`, bytes: st.size, at: st.mtime.toISOString() });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

stories.patch("/:sid", async (c) => {
  const patch = await body(
    c,
    z.object({
      title: z.string().optional(),
      phase: Phase.optional(),
      preferences: Preferences.partial().optional(),
      synopsis: z.string().optional(),
      style: Style.optional(),
      readingDirection: z.enum(["ltr", "rtl"]).optional(),
    }),
  );
  const story = await patchStory(c.req.param("sid"), { ...patch, actor: "user" });
  changed(story.id);
  return c.json({ ok: true });
});

// --- cast e luoghi

stories.post("/:sid/cast", async (c) => {
  const input = await body(c, z.object({ characters: z.array(CharacterInput).default([]), locations: z.array(LocationInput).default([]) }));
  const ids = await upsertCast(c.req.param("sid"), { ...input, actor: "user" });
  changed(c.req.param("sid"));
  return c.json(ids);
});

/** Sposta la storia nel cestino (si può ripristinare). */
stories.delete("/:sid", async (c) => {
  const entry = await trashStory(c.req.param("sid"));
  changed(entry.itemId);
  if (entry.projectId) publish({ type: "project", projectId: entry.projectId });
  return c.json(entry);
});

stories.delete("/:sid/cast/:kind/:id", async (c) => {
  await removeCastMember(c.req.param("sid"), Kind.parse(c.req.param("kind")), c.req.param("id"));
  changed(c.req.param("sid"));
  return c.json({ ok: true });
});

stories.post("/:sid/design", async (c) => {
  const opts = await body(
    c,
    z.object({
      characterIds: z.array(z.string()).optional(),
      locationIds: z.array(z.string()).optional(),
      variants: z.number().int().min(1).max(4).optional(),
      autoApprove: z.boolean().optional(),
      keepIdentity: z.boolean().optional(),
      ...ImageOpts,
    }),
  );
  const r = await generateDesign(c.req.param("sid"), opts);
  changed(c.req.param("sid"));
  return c.json(r);
});

stories.post("/:sid/design/approve", async (c) => {
  const { kind, id, imageId } = await body(c, z.object({ kind: Kind, id: z.string(), imageId: z.string() }));
  const r = await approveDesign(c.req.param("sid"), kind, id, imageId);
  changed(c.req.param("sid"));
  return c.json(r);
});

stories.post("/:sid/cast/:kind/:id/uploads", async (c) => {
  const form = await c.req.parseBody();
  const file = form.file;
  if (!(file instanceof File)) throw new HttpError(400, "Manca il file (campo 'file')");
  if (!file.type.startsWith("image/")) throw new HttpError(400, "Il file deve essere un'immagine");
  const data = Buffer.from(await file.arrayBuffer());
  const v = await addUpload(c.req.param("sid"), Kind.parse(c.req.param("kind")), c.req.param("id"), data, file.name || "author upload");
  changed(c.req.param("sid"));
  return c.json(v);
});

/** Copertina della storia: un'immagine caricata così com'è, o la scelta tra le proposte. */
stories.post("/:sid/cover", async (c) => {
  const form = await c.req.parseBody();
  const file = form.file;
  if (!(file instanceof File)) throw new HttpError(400, "Manca il file (campo 'file')");
  if (!file.type.startsWith("image/")) throw new HttpError(400, "Il file deve essere un'immagine");
  const v = await setStoryCoverImage(c.req.param("sid"), Buffer.from(await file.arrayBuffer()), file.name || "copertina");
  await coverChanged(c.req.param("sid"));
  return c.json(v);
});

stories.post("/:sid/cover/:imageId/approve", async (c) => {
  await approveStoryCover(c.req.param("sid"), c.req.param("imageId"));
  await coverChanged(c.req.param("sid"));
  return c.json({ ok: true });
});

stories.delete("/:sid/cast/:kind/:id/uploads/:uid", async (c) => {
  await removeUpload(c.req.param("sid"), Kind.parse(c.req.param("kind")), c.req.param("id"), c.req.param("uid"));
  changed(c.req.param("sid"));
  return c.json({ ok: true });
});

stories.post("/:sid/cast/:kind/:id/uploads/:uid/use", async (c) => {
  await useUploadAsSheet(c.req.param("sid"), Kind.parse(c.req.param("kind")), c.req.param("id"), c.req.param("uid"));
  changed(c.req.param("sid"));
  return c.json({ ok: true });
});

// --- guardaroba

stories.post("/:sid/cast/character/:id/outfits", async (c) => {
  const id = await upsertOutfit(c.req.param("sid"), c.req.param("id"), await body(c, OutfitInput));
  changed(c.req.param("sid"));
  return c.json({ id });
});

stories.delete("/:sid/cast/character/:id/outfits/:oid", async (c) => {
  await removeOutfit(c.req.param("sid"), c.req.param("id"), c.req.param("oid"));
  changed(c.req.param("sid"));
  return c.json({ ok: true });
});

stories.post("/:sid/cast/character/:id/outfits/generate", async (c) => {
  const opts = await body(c, z.object({ outfitIds: z.array(z.string()).optional(), ...ImageOpts }));
  const r = await generateOutfitImages(c.req.param("sid"), c.req.param("id"), opts);
  changed(c.req.param("sid"));
  return c.json(r);
});

stories.post("/:sid/cast/character/:id/outfits/:oid/default", async (c) => {
  const opts = await body(c, z.object(ImageOpts));
  const r = await setDefaultOutfit(c.req.param("sid"), c.req.param("id"), c.req.param("oid"), opts);
  changed(c.req.param("sid"));
  return c.json(r);
});

// --- viste dei luoghi

stories.post("/:sid/cast/location/:id/views", async (c) => {
  const { draw, ...input } = await body(c, LocationViewInput.extend({ draw: z.boolean().default(false) }));
  const id = await upsertLocationView(c.req.param("sid"), c.req.param("id"), input);
  if (draw) await generateLocationViews(c.req.param("sid"), c.req.param("id"), { viewIds: [id] });
  changed(c.req.param("sid"));
  return c.json({ id });
});

/** Immagine dell'autore: in una vista esistente (viewId) o in una vista nuova. */
stories.post("/:sid/cast/location/:id/views/upload", async (c) => {
  const form = await c.req.parseBody();
  const file = form.file;
  if (!(file instanceof File)) throw new HttpError(400, "Manca il file (campo 'file')");
  if (!file.type.startsWith("image/")) throw new HttpError(400, "Il file deve essere un'immagine");
  const text = (k: string) => (typeof form[k] === "string" && form[k] ? (form[k] as string) : undefined);
  const r = await addLocationViewImage(c.req.param("sid"), c.req.param("id"), Buffer.from(await file.arrayBuffer()), {
    viewId: text("viewId"),
    name: text("name"),
    label: file.name || undefined,
  });
  changed(c.req.param("sid"));
  return c.json(r);
});

stories.post("/:sid/cast/location/:id/views/generate", async (c) => {
  const opts = await body(c, z.object({ viewIds: z.array(z.string()).optional(), engine: EngineEnum.optional(), quality: QualityEnum.optional() }));
  const r = await generateLocationViews(c.req.param("sid"), c.req.param("id"), opts);
  changed(c.req.param("sid"));
  return c.json(r);
});

stories.post("/:sid/cast/location/:id/views/order", async (c) => {
  const { ids } = await body(c, z.object({ ids: z.array(z.string()) }));
  await orderLocationViews(c.req.param("sid"), c.req.param("id"), ids);
  changed(c.req.param("sid"));
  return c.json({ ok: true });
});

stories.post("/:sid/cast/location/:id/views/:vid/select", async (c) => {
  const { imageId } = await body(c, z.object({ imageId: z.string() }));
  await selectLocationViewImage(c.req.param("sid"), c.req.param("id"), c.req.param("vid"), imageId);
  changed(c.req.param("sid"));
  return c.json({ ok: true });
});

stories.delete("/:sid/cast/location/:id/views/:vid", async (c) => {
  await removeLocationView(c.req.param("sid"), c.req.param("id"), c.req.param("vid"));
  changed(c.req.param("sid"));
  return c.json({ ok: true });
});

// --- stile grafico e narrativo

stories.post("/:sid/style/preset", async (c) => {
  const { presetId, notes } = await body(c, z.object({ presetId: z.string(), notes: z.string().optional() }));
  const style = await applyStylePreset(c.req.param("sid"), presetId, notes);
  changed(c.req.param("sid"));
  return c.json(style);
});

stories.post("/:sid/style/samples", async (c) => {
  const opts = await body(c, z.object({ subject: z.string().optional(), n: z.number().int().min(1).max(4).optional(), ...ImageOpts }));
  const r = await generateStyleSamples(c.req.param("sid"), opts);
  changed(c.req.param("sid"));
  return c.json(r);
});

stories.post("/:sid/style/samples/:imageId/approve", async (c) => {
  await approveStyleSample(c.req.param("sid"), c.req.param("imageId"));
  changed(c.req.param("sid"));
  return c.json({ ok: true });
});

stories.post("/:sid/narrative/preset", async (c) => {
  const { presetId } = await body(c, z.object({ presetId: z.string() }));
  const r = await applyNarrativePreset(c.req.param("sid"), presetId);
  changed(c.req.param("sid"));
  return c.json(r);
});

stories.delete("/:sid/narrative", async (c) => {
  for (const id of await clearNarrativeStyle(c.req.param("sid"))) changed(id);
  return c.json({ ok: true });
});

stories.put("/:sid/narrative", async (c) => {
  const patch = await body(c, NarrativeStyle.partial());
  const r = await setNarrativeStyle(c.req.param("sid"), patch, "user");
  changed(c.req.param("sid"));
  return c.json(r);
});

stories.post("/:sid/narrative/tests", async (c) => {
  const input = await body(c, z.object({ prompt: z.string(), output: z.string(), styleId: z.string().optional(), analysis: z.string().optional(), model: z.string().optional() }));
  const r = await addStyleTest(c.req.param("sid"), input);
  changed(c.req.param("sid"));
  return c.json(r);
});

stories.patch("/:sid/narrative/tests/:tid", async (c) => {
  const patch = await body(c, z.object({ analysis: z.string().optional(), output: z.string().optional() }));
  await updateStyleTest(c.req.param("sid"), c.req.param("tid"), patch);
  changed(c.req.param("sid"));
  return c.json({ ok: true });
});

stories.delete("/:sid/narrative/tests/:tid", async (c) => {
  await removeStyleTest(c.req.param("sid"), c.req.param("tid"));
  changed(c.req.param("sid"));
  return c.json({ ok: true });
});

// --- trama, sceneggiatura e vignette

stories.post("/:sid/pitches/select", async (c) => {
  const { pitchId, notes } = await body(c, z.object({ pitchId: z.string(), notes: z.string().optional() }));
  const p = await selectPitch(c.req.param("sid"), pitchId, notes);
  changed(c.req.param("sid"));
  return c.json(p);
});

stories.post("/:sid/script", async (c) => {
  const input = await body(
    c,
    z.object({ scenes: z.array(SceneInput).optional(), pages: z.array(ScriptPageInput).min(1).max(40), mode: z.enum(["replace", "append", "pages"]).optional(), startPage: z.number().int().min(1).optional() }),
  );
  const r = await saveScript(c.req.param("sid"), input);
  changed(c.req.param("sid"));
  return c.json(r);
});

stories.patch("/:sid/panels/:pid", async (c) => {
  const patch = await body(c, PanelPatch);
  const r = await updatePanel(c.req.param("sid"), c.req.param("pid"), patch, "user");
  changed(c.req.param("sid"));
  return c.json(r);
});

stories.post("/:sid/layout", async (c) => {
  const input = await body(c, z.object({ page: z.number().int().optional(), templateId: z.string().optional() }));
  const r = await applyLayout(c.req.param("sid"), input);
  changed(c.req.param("sid"));
  return c.json(r);
});

// --- generazioni

stories.post("/:sid/thumbnails", async (c) => {
  const opts = await body(
    c,
    z.object({ pages: z.array(z.number().int()).optional(), panelIds: z.array(z.string()).optional(), engine: EngineEnum.optional(), onlyMissing: z.boolean().optional() }),
  );
  const r = await generateThumbnails(c.req.param("sid"), opts);
  changed(c.req.param("sid"));
  return c.json(r);
});

stories.post("/:sid/production", async (c) => {
  const opts = await body(
    c,
    z.object({
      pages: z.array(z.number().int()).optional(),
      panelIds: z.array(z.string()).optional(),
      onlyMissing: z.boolean().optional(),
      lettering: LetteringEnum.optional(),
      ...ImageOpts,
    }),
  );
  const r = await startProduction(c.req.param("sid"), opts);
  changed(c.req.param("sid"));
  return c.json(r);
});

stories.post("/:sid/production/cancel", async (c) => {
  const n = await cancelProduction(c.req.param("sid"));
  changed(c.req.param("sid"));
  return c.json({ cancelled: n });
});

stories.post("/:sid/panels/:pid/regenerate", async (c) => {
  const opts = await body(c, z.object({ fix: z.string().optional(), lettering: LetteringEnum.optional(), ...ImageOpts }));
  await regeneratePanel(c.req.param("sid"), c.req.param("pid"), opts);
  changed(c.req.param("sid"));
  return c.json({ ok: true });
});

stories.post("/:sid/panels/:pid/review", async (c) => {
  const input = await body(c, z.object({ ok: z.boolean(), notes: z.string().default(""), autoFix: z.boolean().optional(), fix: z.string().optional() }));
  const r = await reviewPanel(c.req.param("sid"), c.req.param("pid"), input);
  changed(c.req.param("sid"));
  return c.json(r);
});

stories.post("/:sid/pages/:n/sheet", async (c) => {
  const opts = await body(c, z.object({ lettering: z.enum(["none", "model"]).optional(), ...ImageOpts }));
  const r = await generatePageSheet(c.req.param("sid"), { page: Number(c.req.param("n")), ...opts });
  changed(c.req.param("sid"));
  return c.json(r);
});

stories.patch("/:sid/pages/:n", async (c) => {
  const { useSheet } = await body(c, z.object({ useSheet: z.boolean() }));
  await usePageSheet(c.req.param("sid"), Number(c.req.param("n")), useSheet);
  changed(c.req.param("sid"));
  return c.json({ ok: true });
});

stories.post("/:sid/render", async (c) => {
  const opts = await body(c, z.object({ pages: z.array(z.number().int()).optional(), lettering: z.boolean().optional() }));
  const r = await renderPages(c.req.param("sid"), opts);
  changed(c.req.param("sid"));
  return c.json(r);
});

stories.post("/:sid/export", async (c) => {
  const opts = await body(c, z.object({ format: z.enum(["pdf", "cbz"]).optional(), cover: z.boolean().optional() }));
  const r = await exportStory(c.req.param("sid"), opts);
  changed(c.req.param("sid"));
  return c.json(r);
});

// --- file

const MIME: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".pdf": "application/pdf", ".cbz": "application/vnd.comicbook+zip" };

/**
 * Immagine della storia: ridotta e in cache (max = lato lungo), l'originale con
 * max=0, oppure da una model sheet: variant=figure (figura frontale 4:5) o
 * variant=view-<vista> (front, three-quarter, side, back, neutral, joyful, angry).
 */
stories.get("/:sid/image", async (c) => {
  const sid = c.req.param("sid");
  const file = c.req.query("file");
  if (!file) throw new HttpError(400, "Manca il parametro file");
  const max = Number(c.req.query("max") ?? 512);
  const side = Math.min(2048, Math.max(128, max));
  const variant = c.req.query("variant");
  const view = variant?.startsWith("view-") ? (variant.slice(5) as SheetView) : undefined;
  if (view && !SHEET_VIEWS.includes(view)) throw new HttpError(400, `Vista sconosciuta: ${view}`);
  const full = view
    ? await sheetViewFile(sid, file, view, side)
    : variant === "figure"
      ? await figureFile(sid, file, side)
      : max > 0
        ? await previewFile(sid, file, side)
        : storyFile(sid, file);
  const type = MIME[path.extname(full).toLowerCase()] ?? "application/octet-stream";
  return c.body(new Uint8Array(await fs.readFile(full)), 200, { "content-type": type, "cache-control": "private, max-age=31536000, immutable" });
});

/** File esportati (PDF, CBZ), scaricabili. */
stories.get("/:sid/download", async (c) => {
  const rel = c.req.query("file");
  if (!rel || !rel.startsWith("exports/")) throw new HttpError(400, "Si scaricano solo i file in exports/");
  const full = storyFile(c.req.param("sid"), rel);
  const type = MIME[path.extname(full).toLowerCase()] ?? "application/octet-stream";
  return c.body(new Uint8Array(await fs.readFile(full)), 200, {
    "content-type": type,
    "content-disposition": `attachment; filename="${path.basename(full)}"`,
  });
});
