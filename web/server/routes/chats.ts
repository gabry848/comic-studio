import { Hono } from "hono";
import { z } from "../core.js";
import { body } from "../http.js";
import { defaultModelRef, listChatModels } from "../agent/models.js";
import { SECTIONS } from "../agent/prompts.js";
import { ChatSession } from "../agent/session.js";
import { getSettings } from "../settings.js";

/** Chat con l'agent: creazione, messaggi, interruzioni, modello ed effort. Le risposte arrivano via SSE. */

export const chats = new Hono();

const View = z.object({
  storyId: z.string().optional(),
  section: z.enum(SECTIONS).optional(),
  entityKind: z.enum(["character", "location", "panel", "page"]).optional(),
  entityId: z.string().optional(),
});

chats.get("/models", async (c) => {
  const settings = await getSettings();
  const providers = await listChatModels();
  const fallback = await defaultModelRef(settings.chat.model).catch(() => undefined);
  return c.json({ providers, default: fallback, effort: settings.chat.effort });
});

chats.get("/", async (c) => {
  const { projectId, storyId, section } = c.req.query();
  return c.json(await ChatSession.list({ projectId, storyId, section }));
});

/** Crea una chat; con reuse=true riprende l'ultima con lo stesso progetto, storia e sezione. */
chats.post("/", async (c) => {
  const input = await body(
    c,
    z.object({
      projectId: z.string().optional(),
      storyId: z.string().optional(),
      section: z.enum(SECTIONS).default("general"),
      title: z.string().optional(),
      autonomous: z.boolean().optional(),
      model: z.string().optional(),
      effort: z.string().optional(),
      reuse: z.boolean().default(false),
    }),
  );
  if (input.reuse) {
    const [last] = await ChatSession.list({ projectId: input.projectId, storyId: input.section === "general" ? undefined : input.storyId, section: input.section });
    if (last) return c.json((await ChatSession.get(last.id)).view());
  }
  return c.json((await ChatSession.create(input)).view());
});

chats.get("/:id", async (c) => c.json((await ChatSession.get(c.req.param("id"))).view()));

chats.patch("/:id", async (c) => {
  const patch = await body(c, z.object({ autonomous: z.boolean().optional(), model: z.string().optional(), effort: z.string().optional(), title: z.string().optional() }));
  return c.json(await (await ChatSession.get(c.req.param("id"))).update(patch));
});

chats.post("/:id/messages", async (c) => {
  const { text, view } = await body(c, z.object({ text: z.string().min(1), view: View.default({}) }));
  await (await ChatSession.get(c.req.param("id"))).send(text, view);
  return c.json({ ok: true }, 202);
});

chats.post("/:id/steer", async (c) => {
  const { text } = await body(c, z.object({ text: z.string().min(1) }));
  (await ChatSession.get(c.req.param("id"))).steer(text);
  return c.json({ ok: true });
});

chats.post("/:id/abort", async (c) => {
  (await ChatSession.get(c.req.param("id"))).abort();
  return c.json({ ok: true });
});
