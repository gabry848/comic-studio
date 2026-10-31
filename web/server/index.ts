import { WEB_HOST, WEB_PORT, WEB_ROOT } from "./env.js";
import { existsSync } from "node:fs";
import path from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { addMissingBaseOutfits, listStories, loadStory, resumePending, updateStory } from "./core.js";
import { errorStatus } from "./http.js";
import { chats } from "./routes/chats.js";
import { library } from "./routes/library.js";
import { misc } from "./routes/misc.js";
import { projects } from "./routes/projects.js";
import { stories } from "./routes/stories.js";
import { getSettings } from "./settings.js";

/**
 * Servizio web di Comic Studio: API REST + SSE per la web app e l'agent Pi.
 * Ascolta solo su 127.0.0.1: è pensato per l'uso in locale.
 */

export function createApp() {
  const app = new Hono();
  app.onError((err, c) => {
    const status = errorStatus(err);
    if (status === 500) console.error(err);
    return c.json({ error: err.message }, status);
  });
  const api = new Hono();
  api.route("/projects", projects);
  api.route("/stories", stories);
  api.route("/library", library);
  api.route("/chats", chats);
  api.route("/", misc);
  app.route("/api", api);

  // in produzione serve anche il client compilato (in sviluppo lo serve Vite)
  const dist = path.join(WEB_ROOT, "dist");
  if (existsSync(dist)) {
    app.use("/*", serveStatic({ root: path.relative(process.cwd(), dist) }));
    app.get("*", serveStatic({ path: path.relative(process.cwd(), path.join(dist, "index.html")) }));
  }
  return app;
}

/** Storie create prima del vestito principale nel guardaroba: lo aggiunge ai personaggi già disegnati. */
async function migrateWardrobes(): Promise<void> {
  for (const s of await listStories()) {
    const copy = await loadStory(s.id).catch(() => undefined);
    if (!copy || !addMissingBaseOutfits(copy.characters)) continue;
    await updateStory(s.id, (story) => {
      addMissingBaseOutfits(story.characters);
    }).catch(() => undefined);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  await getSettings();
  await migrateWardrobes();
  const resumed = process.env.COMIC_NO_RESUME ? 0 : await resumePending();
  serve({ fetch: createApp().fetch, hostname: WEB_HOST, port: WEB_PORT }, (info) => {
    console.log(`Comic Studio Web su http://${WEB_HOST}:${info.port}${resumed ? ` (ripresi ${resumed} lavori)` : ""}`);
  });
}
