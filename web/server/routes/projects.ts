import { Hono } from "hono";
import { publish } from "../bus.js";
import {
  attachStory,
  createProject,
  createProjectStory,
  EngineEnum,
  listProjects,
  loadProject,
  Preferences,
  projectStories,
  QualityEnum,
  updateProject,
  z,
} from "../core.js";
import { body } from "../http.js";

/** Progetti e storie di un progetto. */

export const projects = new Hono();

projects.get("/", async (c) => c.json(await listProjects()));

projects.post("/", async (c) => {
  const input = await body(c, z.object({ name: z.string().min(1), brief: z.string().optional() }));
  return c.json(await createProject(input));
});

projects.get("/:pid", async (c) => {
  const pid = c.req.param("pid");
  return c.json({ project: await loadProject(pid), stories: await projectStories(pid) });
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
