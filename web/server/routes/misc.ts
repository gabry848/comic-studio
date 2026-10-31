import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { publish, subscribe, type AppEvent } from "../bus.js";
import { budgetStatus, ENGINE_IDS, getConfig, getEngine, importStories, listImportable, listTemplates, listTrash, loadStory, restoreTrash, z } from "../core.js";
import { body } from "../http.js";
import { STYLE_PRESETS } from "../presets.js";
import { getSettings, saveSettings } from "../settings.js";

/** Stato, impostazioni, template di tavola, importatore ed eventi SSE. */

export const misc = new Hono();

misc.get("/status", async (c) => {
  const cfg = getConfig();
  const engines = await Promise.all(
    ENGINE_IDS.map(async (id) => {
      const e = getEngine(id);
      return { id, supportsRefs: e.supportsRefs, default: id === cfg.engine, ...(await e.health()) };
    }),
  );
  return c.json({ dataDir: cfg.dataDir, engines, budget: await budgetStatus() });
});

/** Cestino: storie e progetti eliminati, da ripristinare. */
misc.get("/trash", async (c) => c.json(await listTrash()));

misc.post("/trash/:id/restore", async (c) => {
  const entry = await restoreTrash(c.req.param("id"));
  if (entry.projectId) publish({ type: "project", projectId: entry.projectId });
  for (const id of entry.storyIds) publish({ type: "story", storyId: id });
  return c.json(entry);
});

misc.get("/settings", async (c) => c.json(await getSettings()));
misc.put("/settings", async (c) => c.json(await saveSettings(await c.req.json())));

misc.get("/style-presets", (c) => c.json(STYLE_PRESETS.map(({ id, label, description }) => ({ id, label, description }))));

misc.get("/layout/templates", (c) => c.json(listTemplates(Number(c.req.query("panels")) || undefined)));

/** Storie importabili; per quelle già importate anche il progetto a cui appartengono (per aprirle). */
misc.get("/import/mcp", async (c) => {
  const list = await listImportable();
  return c.json(
    await Promise.all(
      list.map(async (s) => (s.alreadyImported ? { ...s, projectId: (await loadStory(s.id).catch(() => undefined))?.projectId } : s)),
    ),
  );
});
/** Senza projectId ogni storia diventa un progetto nuovo, con il suo titolo. */
misc.post("/import/mcp", async (c) => {
  const { storyIds, projectId } = await body(c, z.object({ storyIds: z.array(z.string()).min(1), projectId: z.string().optional() }));
  const r = await importStories(storyIds, projectId);
  for (const pid of new Set(Object.values(r.projects))) publish({ type: "project", projectId: pid });
  return c.json(r);
});

/** Un solo flusso per tutta l'app: il client filtra per storia, progetto o chat. */
misc.get("/events", (c) =>
  streamSSE(c, async (stream) => {
    const queue: AppEvent[] = [];
    let wake: (() => void) | undefined;
    const off = subscribe((e) => {
      queue.push(e);
      wake?.();
    });
    stream.onAbort(() => {
      off();
      wake?.();
    });
    await stream.writeSSE({ event: "hello", data: "{}" });
    while (!stream.aborted) {
      if (!queue.length) {
        await Promise.race([new Promise<void>((r) => (wake = r)), stream.sleep(25_000)]);
        wake = undefined;
        if (!queue.length && !stream.aborted) await stream.writeSSE({ event: "ping", data: "{}" });
        continue;
      }
      const e = queue.shift()!;
      await stream.writeSSE({ event: e.type, data: JSON.stringify(e) });
    }
  }),
);
