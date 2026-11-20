/**
 * Tool per i client esterni (porta MCP): token, catalogo adattato e convertibile
 * in zod, chiamate che scrivono nello studio e ne pubblicano gli eventi, progetto
 * e conferma passati come parametri, classificazione delle scritture. E il lock
 * che tiene un solo processo per cartella dati.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";

const dataDir = mkdtempSync(path.join(tmpdir(), "comic-agent-"));
process.env.COMIC_WEB_DATA_DIR = dataDir;
process.env.IMAGE_ENGINE = "mock";
process.env.COMIC_NO_RESUME = "1";

const { createApp } = await import("../server/index.js");
const { agentToken } = await import("../server/routes/agent.js");
const { subscribe } = await import("../server/bus.js");
const { TOOL_DEFS } = await import("../server/agent/tools.js");
const { WRITES, writesOf } = await import("../server/agent/writes.js");
const { claimDataDir, releaseDataDir, z } = await import("../server/core.js");

const app = createApp();
after(() => rmSync(dataDir, { recursive: true, force: true }));

const headers = () => ({ "content-type": "application/json", "x-comic-agent-token": agentToken() });
type Result = { content: { type: string; text: string }[]; structuredContent?: Record<string, any>; isError?: boolean };
type Catalog = { name: string; inputSchema: { properties?: Record<string, unknown>; required?: string[] }; readOnly: boolean; destructive: boolean; visibility?: string }[];

async function call(name: string, args: Record<string, unknown>): Promise<Result> {
  const res = await app.request(`/api/agent/tools/${name}`, { method: "POST", headers: headers(), body: JSON.stringify({ args }) });
  assert.equal(res.status, 200);
  return (await res.json()) as Result;
}

async function catalog(): Promise<Catalog> {
  return (await (await app.request("/api/agent/tools", { headers: headers() })).json()) as Catalog;
}

const idIn = (r: Result, key: string) => new RegExp(`${key}=([a-z0-9-]+_[a-f0-9]{6})`).exec(r.content[0]!.text)?.[1];

/** Chi scrive dall'esterno lavora in una sessione (le regole sono provate in work.test.ts). */
async function session(args: Record<string, unknown>): Promise<string> {
  const r = await call("work_start", { intent: "prova", ...args });
  assert.ok(!r.isError, r.content[0]!.text);
  return r.structuredContent!.workId as string;
}

test("senza il token giusto lo studio rifiuta", async () => {
  assert.equal((await app.request("/api/agent/tools")).status, 401);
  assert.equal((await app.request("/api/agent/tools", { headers: { "x-comic-agent-token": "sbagliato" } })).status, 401);
});

test("ogni tool della chat dice cosa scrive", () => {
  const names = TOOL_DEFS.map((d) => d.name);
  assert.deepEqual(names.filter((n) => !(n in WRITES)), [], "tool da classificare in writes.ts");
  assert.deepEqual(Object.keys(WRITES).filter((n) => !names.includes(n)), [], "voci di writes.ts senza tool");

  assert.equal(writesOf("story_get", { storyId: "s" }), undefined);
  assert.deepEqual(writesOf("cast_upsert", { storyId: "s", characters: [{}], props: [{}] }), [
    { storyId: "s", section: "characters" },
    { storyId: "s", section: "props" },
  ]);
  assert.deepEqual(writesOf("story_update", { storyId: "s", style: {} }), [{ storyId: "s", section: "style" }]);
  assert.deepEqual(writesOf("cover_approve", { target: "project", imageId: "i" }, { projectId: "p" }), [{ projectId: "p", section: "info" }]);
  assert.deepEqual(writesOf("cover_approve", { storyId: "s", imageId: "i" }), [{ storyId: "s", section: "reader" }]);
  assert.deepEqual(writesOf("outdated_update", { storyId: "s", action: "regenerate", items: [{ kind: "panel", id: "p1" }] }), [{ storyId: "s", section: "production" }]);
  assert.deepEqual(writesOf("project_create", { name: "x" }), []);
});

test("il catalogo: niente tool solo web, schemi adattati e convertibili in zod", async () => {
  const tools = await catalog();
  const byName = new Map(tools.map((t) => [t.name, t]));
  for (const n of ["story_get", "project_list", "outfit_upsert", "role_brief", "ui_snapshot", "ui_image"]) assert.ok(byName.has(n), n);
  for (const n of ["delegate", "gate", "reference_add", "cover_set_image"]) assert.ok(!byName.has(n), n);
  assert.equal(byName.get("ui_snapshot")?.visibility, "app");

  assert.ok(!("attachmentIds" in byName.get("cover_generate")!.inputSchema.properties!));
  assert.ok(!("attachmentId" in byName.get("location_view_upsert")!.inputSchema.properties!));
  assert.ok("projectId" in byName.get("story_list")!.inputSchema.properties!);
  assert.ok("confirmed" in byName.get("story_trash")!.inputSchema.properties!);

  assert.equal(byName.get("story_get")!.readOnly, true);
  assert.equal(byName.get("cast_upsert")!.readOnly, false);
  assert.equal(byName.get("story_trash")!.destructive, true);
  for (const t of tools) assert.doesNotThrow(() => z.fromJSONSchema(t.inputSchema as Parameters<typeof z.fromJSONSchema>[0]), t.name);
});

test("una chiamata esterna scrive nello studio e avvisa il browser", async () => {
  const storyId = idIn(await call("story_create", { request: "Un faro che si riaccende", title: "Il faro" }), "storyId");
  assert.ok(storyId);

  const workId = await session({ storyId, sections: ["characters"] });
  const events: unknown[] = [];
  const stop = subscribe((e) => events.push(e));
  const cast = await call("cast_upsert", { storyId, workId, characters: [{ name: "Lia", role: "protagonist", description: "Guardiana del faro", visual: "young woman" }] });
  stop();
  await call("work_done", { workId, summary: "Lia aggiunta" });
  assert.ok(!cast.isError, cast.content[0]?.text);
  assert.ok(events.some((e) => (e as { type: string; storyId?: string }).type === "story" && (e as { storyId: string }).storyId === storyId));

  const snap = await call("ui_snapshot", { storyId });
  assert.equal(snap.structuredContent?.story.characters[0].name, "Lia");
});

test("il progetto si passa come parametro dove la chat usa quello aperto", async () => {
  const projectId = idIn(await call("project_create", { name: "Porta MCP", brief: "Prova", cover: false }), "projectId");
  assert.ok(projectId);
  const workId = await session({ projectId, sections: ["info"] });
  const inside = idIn(await call("story_create", { request: "Dentro", projectId, workId }), "storyId");
  const outside = idIn(await call("story_create", { request: "Fuori" }), "storyId");
  await call("work_done", { workId, summary: "storia creata" });

  const listed = (await call("story_list", { projectId })).content[0]!.text;
  assert.ok(listed.includes(inside!) && !listed.includes(outside!));
  assert.match((await call("cover_view", { target: "project" })).content[0]!.text, /progetto/i);
});

test("il cestino agisce solo con confirmed: true", async () => {
  const storyId = idIn(await call("story_create", { request: "Da buttare" }), "storyId");
  const workId = await session({ storyId, sections: ["all"] });
  const refused = await call("story_trash", { storyId, workId });
  assert.equal(refused.isError, true);
  assert.match(refused.content[0]!.text, /confirmed: true/);
  assert.equal((await call("story_get", { storyId })).isError, undefined);

  const done = await call("story_trash", { storyId, workId, confirmed: true });
  assert.ok(!done.isError, done.content[0]!.text);
  assert.equal((await call("story_get", { storyId })).isError, true);
  await call("work_done", { workId, summary: "storia nel cestino" });
});

test("widget: i clic passano da ui_action senza sessione, con gli argomenti che i widget mandano", async () => {
  // gli argomenti esatti dei widget in views/: ogni chiave deve esistere nello schema dello studio
  const sent: Record<string, Record<string, unknown>> = {
    design_approve: { storyId: "s", kind: "character", id: "c", imageId: "i" },
    design_generate: { storyId: "s", characterIds: ["c"], locationIds: [], variants: 2 },
    pages_render: { storyId: "s" },
    panel_regenerate: { storyId: "s", panelId: "p", fix: "più luce" },
    panel_review: { storyId: "s", panelId: "p", ok: true, notes: "Approvata dall'utente", autoFix: false },
    panel_update: { storyId: "s", panelId: "p", selectedVersionId: "v" },
    pitch_select: { storyId: "s", pitchId: "p1", notes: "così" },
    production_cancel: { storyId: "s" },
    production_start: { storyId: "s", onlyMissing: true },
    story_export: { storyId: "s", format: "pdf", cover: true },
    thumbnails_generate: { storyId: "s", onlyMissing: true },
  };
  const byName = new Map((await catalog()).map((t) => [t.name, t]));
  assert.equal(byName.get("ui_action")?.visibility, "app");
  for (const [name, args] of Object.entries(sent)) {
    const schema = byName.get(name)!.inputSchema;
    assert.deepEqual(Object.keys(args).filter((k) => !(k in schema.properties!)), [], `${name}: chiavi che lo studio non conosce`);
    assert.doesNotThrow(() => z.fromJSONSchema(schema as Parameters<typeof z.fromJSONSchema>[0]).parse(args), name);
  }

  const storyId = idIn(await call("story_create", { request: "Un clic dal widget" }), "storyId");
  assert.equal((await call("production_cancel", { storyId })).isError, true, "da Claude serve la sessione");
  const click = await call("ui_action", { tool: "production_cancel", args: { storyId } });
  assert.ok(!click.isError, click.content[0]?.text);
  assert.equal((await call("ui_action", { tool: "cast_upsert", args: { storyId } })).isError, true, "solo i clic dei widget");
});

test("studio_status: motori, budget, progetti e storie dello studio", async () => {
  const projectId = idIn(await call("project_create", { name: "Stato", brief: "Prova", cover: false }), "projectId");
  const text = (await call("studio_status", { checkEngines: true })).content[0]!.text;
  const status = JSON.parse(text.slice(text.indexOf("\n") + 1));
  assert.equal(status.engines.mock.ok, true);
  assert.ok(status.projects.some((p: { id: string }) => p.id === projectId));
  assert.ok(status.budget);
});

test("errori: argomenti sbagliati, tool solo web", async () => {
  assert.equal((await call("story_get", { storyId: 42 })).isError, true);
  assert.match((await call("delegate", { role: "screenwriter", task: "x" })).content[0]!.text, /sconosciuto/);
  assert.match((await call("reference_add", { storyId: "x", kind: "character", id: "y" })).content[0]!.text, /sconosciuto/);
});

test("un solo processo per cartella dati", () => {
  claimDataDir("test");
  releaseDataDir();
  // un processo vivo nato prima del lock (il padre di questo test) la tiene occupata
  writeFileSync(path.join(dataDir, ".owner.lock"), JSON.stringify({ pid: process.ppid, role: "altro studio", startedAt: new Date().toISOString() }));
  assert.throws(() => claimDataDir("test"), /già usata da altro studio/);
  // un processo che non esiste più non la tiene
  writeFileSync(path.join(dataDir, ".owner.lock"), JSON.stringify({ pid: 999_999, role: "morto", startedAt: new Date().toISOString() }));
  assert.doesNotThrow(() => claimDataDir("test"));
  releaseDataDir();
});
