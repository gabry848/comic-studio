import fs from "node:fs/promises";
import { Hono } from "hono";
import { publish } from "../bus.js";
import {
  approveProjectCover,
  attachStory,
  cachedPreview,
  createProject,
  createProjectStory,
  EngineEnum,
  listProjects,
  loadProject,
  loadStory,
  Preferences,
  projectAssetFile,
  projectStories,
  QualityEnum,
  setProjectCoverImage,
  trashProject,
  usableImage,
  updateProject,
  z,
} from "../core.js";
import { body, HttpError } from "../http.js";

/** Progetti e storie di un progetto. */

export const projects = new Hono();

type Cover = { storyId: string; file: string; figure: boolean; cover?: boolean };

/**
 * Copertina della storia: quella disegnata o caricata, se c'è; altrimenti fino a
 * tre personaggi (model sheet scelta o foto caricata), messi a vignette.
 */
async function storyCovers(storyId: string): Promise<{ covers: Cover[]; coverStatus?: string }> {
  const s = await loadStory(storyId).catch(() => undefined);
  if (!s) return { covers: [] };
  const coverStatus = s.cover.status;
  const cover = usableImage(s.cover);
  if (cover) return { covers: [{ storyId, file: cover.file, figure: false, cover: true }], coverStatus };
  const rank = { protagonist: 0, main: 1, secondary: 2, extra: 3 };
  const out: Cover[] = [];
  for (const c of [...s.characters].sort((a, b) => rank[a.role] - rank[b.role])) {
    const sheet = c.sheet.candidates.find((v) => v.id === c.sheet.approvedId) ?? c.sheet.candidates.at(-1);
    const img = sheet ?? c.uploads.at(-1);
    if (img) out.push({ storyId, file: img.file, figure: Boolean(sheet && sheet.engine !== "upload") });
    if (out.length === 3) break;
  }
  return { covers: out, coverStatus };
}

const withCovers = async (pid: string) => Promise.all((await projectStories(pid)).map(async (s) => ({ ...s, ...(await storyCovers(s.id)) })));

/** Senza copertina del progetto: la prima copertina vera di una storia, altrimenti i personaggi. */
function projectCovers(stories: { covers: Cover[] }[]): Cover[] {
  const all = stories.flatMap((s) => s.covers);
  const real = all.find((c) => c.cover);
  return real ? [real] : all.slice(0, 3);
}

/** URL della copertina del progetto, se c'è. */
function projectImage(pid: string, asset: Parameters<typeof usableImage>[0], max = 600): string | undefined {
  const v = usableImage(asset);
  return v ? `/api/projects/${pid}/image?file=${encodeURIComponent(v.file)}&max=${max}` : undefined;
}

projects.get("/", async (c) => {
  const list = await listProjects();
  return c.json(
    await Promise.all(
      list.map(async ({ cover, ...p }) => ({ ...p, image: projectImage(p.id, cover), coverStatus: cover.status, covers: projectCovers(await withCovers(p.id)) })),
    ),
  );
});

projects.post("/", async (c) => {
  const input = await body(c, z.object({ name: z.string().min(1), brief: z.string().optional() }));
  return c.json(await createProject(input));
});

projects.get("/:pid", async (c) => {
  const pid = c.req.param("pid");
  const project = await loadProject(pid);
  const stories = await withCovers(pid);
  return c.json({ project: { ...project, image: projectImage(pid, project.cover, 1000) }, stories, covers: projectCovers(stories) });
});

/** Immagine del progetto (copertina e proposte): ridotta e in cache, l'originale con max=0. */
projects.get("/:pid/image", async (c) => {
  const pid = c.req.param("pid");
  const file = c.req.query("file");
  if (!file) throw new HttpError(400, "Manca il parametro file");
  const max = Number(c.req.query("max") ?? 512);
  const side = Math.min(2048, Math.max(128, max));
  const src = projectAssetFile(pid, file);
  const full = max > 0 ? await cachedPreview(src, projectAssetFile(pid, `cache/${side}/${file.replace(/[\\/]/g, "__")}.jpg`), side) : src;
  const type = full.endsWith(".jpg") ? "image/jpeg" : "image/png";
  return c.body(new Uint8Array(await fs.readFile(full)), 200, { "content-type": type, "cache-control": "private, max-age=31536000, immutable" });
});

/** Carica un'immagine come copertina del progetto, così com'è. */
projects.post("/:pid/cover", async (c) => {
  const { file } = await c.req.parseBody();
  if (!(file instanceof File)) throw new HttpError(400, "Manca il file (campo 'file')");
  if (!file.type.startsWith("image/")) throw new HttpError(400, "Il file deve essere un'immagine");
  const v = await setProjectCoverImage(c.req.param("pid"), Buffer.from(await file.arrayBuffer()), file.name || "copertina");
  publish({ type: "project", projectId: c.req.param("pid") });
  return c.json(v);
});

projects.post("/:pid/cover/:imageId/approve", async (c) => {
  await approveProjectCover(c.req.param("pid"), c.req.param("imageId"));
  publish({ type: "project", projectId: c.req.param("pid") });
  return c.json({ ok: true });
});

projects.patch("/:pid", async (c) => {
  const patch = await body(
    c,
    z.object({
      name: z.string().min(1).optional(),
      brief: z.string().optional(),
      archived: z.boolean().optional(),
      storyIds: z.array(z.string()).optional(),
      defaults: z
        .object({
          chatModel: z.string().optional(),
          effort: z.string().optional(),
          imageEngine: EngineEnum.optional(),
          quality: QualityEnum.optional(),
          autonomous: z.boolean().optional(),
        })
        .optional(),
    }),
  );
  const { project } = await updateProject(c.req.param("pid"), (p) => {
    if (patch.name) p.name = patch.name;
    if (patch.brief !== undefined) p.brief = patch.brief;
    if (patch.archived !== undefined) p.archived = patch.archived;
    if (patch.storyIds) p.storyIds = patch.storyIds;
    if (patch.defaults) p.defaults = { ...p.defaults, ...patch.defaults };
  });
  publish({ type: "project", projectId: project.id });
  return c.json(project);
});

/** Sposta il progetto e le sue storie nel cestino (si possono ripristinare). */
projects.delete("/:pid", async (c) => {
  const entry = await trashProject(c.req.param("pid"));
  publish({ type: "project", projectId: entry.itemId });
  return c.json(entry);
});

projects.post("/:pid/stories", async (c) => {
  const input = await body(
    c,
    z.object({ request: z.string().min(1), title: z.string().optional(), language: z.string().optional(), preferences: Preferences.optional() }),
  );
  const story = await createProjectStory(c.req.param("pid"), input);
  publish({ type: "project", projectId: c.req.param("pid") });
  return c.json(story);
});

projects.post("/:pid/attach", async (c) => {
  const { storyId } = await body(c, z.object({ storyId: z.string() }));
  await attachStory(c.req.param("pid"), storyId);
  publish({ type: "project", projectId: c.req.param("pid") });
  return c.json({ ok: true });
});
