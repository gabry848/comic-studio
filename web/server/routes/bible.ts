import { Hono } from "hono";
import { publish } from "../bus.js";
import {
  attachStoryToBible,
  bibleOverview,
  bibleSynced,
  ensureBible,
  importProjectBible,
  keepInStory,
  loadProject,
  loadStory,
  promoteToProject,
  setStyleInherit,
  usableImage,
  useFromProject,
  z,
  type Character,
  type Location,
} from "../core.js";
import { body, HttpError } from "../http.js";

/** Bibbia del progetto: cast, ambienti e stili comuni, e cosa ne usa ogni storia. */

export const bible = new Hono();

const Kind = z.enum(["character", "location"]);

/** Immagine con cui mostrare l'elemento (model sheet o foto d'ambiente scelta, o un caricamento). */
function thumb(e: Character | Location): string | undefined {
  const asset = "sheet" in e ? e.sheet : e.image;
  return (usableImage(asset) ?? e.uploads.at(-1))?.file;
}

bible.get("/projects/:pid/bible", async (c) => c.json(await bibleOverview(c.req.param("pid"))));

/** Porta nel progetto personaggi, ambienti e stili che sono solo nelle storie. */
bible.post("/projects/:pid/bible/import", async (c) => {
  const pid = c.req.param("pid");
  const r = await importProjectBible(pid);
  for (const sid of (await loadProject(pid)).storyIds) publish({ type: "story", storyId: sid });
  publish({ type: "project", projectId: pid });
  return c.json(r);
});

/** Per le pagine di una storia: gli elementi del progetto e quali usa, e se gli stili sono ereditati. */
bible.get("/stories/:sid/bible", async (c) => {
  const story = await loadStory(c.req.param("sid"));
  if (!story.projectId) return c.json({ available: false });
  if (story.kind === "bible") return c.json({ available: true, isBible: true, bibleId: story.id });
  const b = await loadStory(await ensureBible(story.projectId));
  const l = story.projectLinks;
  return c.json({
    available: true,
    isBible: false,
    bibleId: b.id,
    enabled: l.enabled,
    characters: b.characters.map((x) => ({ id: x.id, name: x.name, role: x.role, file: thumb(x), used: l.enabled && l.characters.includes(x.id) })),
    locations: b.locations.map((x) => ({ id: x.id, name: x.name, file: thumb(x), used: l.enabled && l.locations.includes(x.id) })),
    linked: { characters: l.enabled ? l.characters : [], locations: l.enabled ? l.locations : [] },
    style: { inherit: l.enabled && l.style, project: b.style?.name, file: usableImage(b.styleSamples)?.file, preset: b.style?.preset },
    narrative: { inherit: l.enabled && l.narrative, project: Boolean(b.narrativeStyle) },
  });
});

/** Dopo un'azione: aspetta l'allineamento, poi aggiorna storia e progetto nel browser. */
async function done(storyId: string) {
  await bibleSynced();
  const s = await loadStory(storyId);
  publish({ type: "story", storyId });
  if (s.projectId) publish({ type: "project", projectId: s.projectId });
}

bible.post("/stories/:sid/bible/use", async (c) => {
  const { kind, id, on } = await body(c, z.object({ kind: Kind, id: z.string(), on: z.boolean() }));
  await useFromProject(c.req.param("sid"), kind, id, on);
  await done(c.req.param("sid"));
  return c.json({ ok: true });
});

bible.post("/stories/:sid/bible/promote", async (c) => {
  const { kind, id } = await body(c, z.object({ kind: Kind, id: z.string() }));
  const r = await promoteToProject(c.req.param("sid"), kind, id);
  await done(c.req.param("sid"));
  return c.json(r);
});

bible.post("/stories/:sid/bible/keep", async (c) => {
  const { kind, id } = await body(c, z.object({ kind: Kind, id: z.string() }));
  await keepInStory(c.req.param("sid"), kind, id);
  await done(c.req.param("sid"));
  return c.json({ ok: true });
});

bible.post("/stories/:sid/bible/inherit", async (c) => {
  const { what, inherit } = await body(c, z.object({ what: z.enum(["style", "narrative"]), inherit: z.boolean() }));
  await setStyleInherit(c.req.param("sid"), what, inherit);
  await done(c.req.param("sid"));
  return c.json({ ok: true });
});

bible.post("/stories/:sid/bible/attach", async (c) => {
  const sid = c.req.param("sid");
  const s = await loadStory(sid);
  if (!s.projectId) throw new HttpError(400, "La storia non fa parte di un progetto");
  const r = await attachStoryToBible(sid);
  await done(sid);
  return c.json(r);
});
