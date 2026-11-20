import { randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Hono } from "hono";
import { getConfig, z } from "../core.js";
import { body } from "../http.js";
import { callExternal, externalCatalog } from "../agent/external.js";

/**
 * Tool dell'agent per i client esterni attraverso la porta MCP: catalogo e
 * chiamata (gli adattamenti stanno in agent/external.ts). Le chiamate chiedono
 * il token di <dataDir>/agent-token, che la porta MCP legge dallo stesso file.
 */

export const agent = new Hono();

let token: string | undefined;
/** Token per la porta MCP: creato al primo uso (lo studio lo chiama all'avvio, così la porta lo trova già). */
export function agentToken(): string {
  if (token) return token;
  const file = path.join(getConfig().dataDir, "agent-token");
  if (!existsSync(file)) writeFileSync(file, randomBytes(24).toString("hex"), { mode: 0o600 });
  return (token = readFileSync(file, "utf8").trim());
}

agent.use("*", async (c, next) => {
  const given = Buffer.from(c.req.header("x-comic-agent-token") ?? "");
  const expected = Buffer.from(agentToken());
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return c.json({ error: "Token dell'agent mancante o sbagliato" }, 401);
  await next();
});

agent.get("/tools", (c) => c.json(externalCatalog()));

const Call = z.object({ args: z.record(z.string(), z.unknown()).default({}), projectId: z.string().optional() });

agent.post("/tools/:name", async (c) => {
  const { args, projectId } = await body(c, Call);
  return c.json(await callExternal(c.req.param("name"), args, { projectId, signal: c.req.raw.signal }));
});
