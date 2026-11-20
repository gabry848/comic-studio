import { WEB_HOST, WEB_PORT, WEB_ROOT } from "./env.js";
import { existsSync } from "node:fs";
import path from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { claimDataDir, listProjects, listStories, loadStory, migrateWardrobe, resumePending, resumeProjectCovers, updateStory } from "./core.js";
import { publish } from "./bus.js";
import { errorStatus } from "./http.js";
import { ChatSession } from "./agent/session.js";
import { agent, agentToken } from "./routes/agent.js";
import { work, workGuard } from "./routes/work.js";
import { startSweeper } from "./work.js";
import { bible } from "./routes/bible.js";
import { chats } from "./routes/chats.js";
import { library } from "./routes/library.js";
import { misc } from "./routes/misc.js";
import { projects } from "./routes/projects.js";
import { settings } from "./routes/settings.js";
import { stories } from "./routes/stories.js";
import { loadProviderKeys } from "./providers.js";
import { getSettings } from "./settings.js";
import { initUsageLedger } from "./usage.js";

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
  // le modifiche fatte a mano si fermano sulle sezioni che un agent sta usando
  api.use("*", workGuard);
  api.route("/work", work);
  api.route("/projects", projects);
  api.route("/stories", stories);
  api.route("/library", library);
  api.route("/chats", chats);
  api.route("/agent", agent);
  api.route("/", bible);
  api.route("/", settings);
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

/** Guardaroba del modello precedente: ogni versione dei personaggi riceve il suo vestito di base (senza disegnarlo). */
async function migrateWardrobes(): Promise<void> {
  for (const s of await listStories()) {
    const copy = await loadStory(s.id).catch(() => undefined);
    if (!copy?.characters.map(migrateWardrobe).some(Boolean)) continue;
    await updateStory(s.id, (story) => {
      for (const c of story.characters) migrateWardrobe(c);
    }).catch(() => undefined);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  // un solo processo per cartella dati: un secondo studio sugli stessi dati rifiuta di partire
  claimDataDir("studio web");
  agentToken();
  // le sessioni di lavoro degli agent esterni scadono dopo un quarto d'ora senza chiamate
  startSweeper();
  // prima le chiavi salvate dalle Impostazioni, poi le impostazioni che ne dipendono
  await loadProviderKeys();
  await getSettings();
  // il registro dei costi della chat parte dalle conversazioni già salvate, prima che ne arrivino di nuove
  await initUsageLedger();
  await migrateWardrobes();
  const resumed = process.env.COMIC_NO_RESUME
    ? 0
    : (await resumePending()) +
      (await resumeProjectCovers(
        (await listProjects()).map((p) => p.id),
        (projectId) => publish({ type: "project", projectId }),
      ));
  serve({ fetch: createApp().fetch, hostname: WEB_HOST, port: WEB_PORT }, (info) => {
    console.log(`Comic Studio Web su http://${WEB_HOST}:${info.port}${resumed ? ` (ripresi ${resumed} lavori)` : ""}`);
  });
  // corse dell'agent interrotte dal riavvio (per esempio in sviluppo, quando cambia il codice)
  if (!process.env.COMIC_NO_RESUME) {
    const chatsResumed = await ChatSession.resumeAll();
    if (chatsResumed) console.log(`Riprese ${chatsResumed} chat dell'agent rimaste a metà`);
  }
}
