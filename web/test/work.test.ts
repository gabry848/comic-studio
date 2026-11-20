/**
 * Sessioni di lavoro: ambiti annidati e Bibbia condivisa, sessione obbligatoria
 * per chi scrive dall'esterno, allargamento automatico, modifiche a mano fermate
 * con 423, agent della web app bloccato, revoca, scadenza, chiusura con riassunto.
 */
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from "@earendil-works/pi-ai";

const dataDir = mkdtempSync(path.join(tmpdir(), "comic-work-"));
process.env.COMIC_WEB_DATA_DIR = dataDir;
process.env.IMAGE_ENGINE = "mock";
process.env.COMIC_NO_RESUME = "1";

const { createApp } = await import("../server/index.js");
const { agentToken } = await import("../server/routes/agent.js");
const { registerProvider } = await import("../server/agent/models.js");
const { subscribe } = await import("../server/bus.js");
const work = await import("../server/work.js");
const core = await import("../server/core.js");

const app = createApp();
const faux = fauxProvider({ provider: "faux", models: [{ id: "faux-1", reasoning: false }] });
registerProvider(faux.provider);
after(() => rmSync(dataDir, { recursive: true, force: true }));

type Result = { content: { type: string; text: string }[]; structuredContent?: Record<string, any>; isError?: boolean };

async function tool(name: string, args: Record<string, unknown>): Promise<Result> {
  const res = await app.request(`/api/agent/tools/${name}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-comic-agent-token": agentToken() },
    body: JSON.stringify({ args }),
  });
  return (await res.json()) as Result;
}

async function rest(method: string, url: string, payload?: unknown): Promise<{ status: number; data: any }> {
  const res = await app.request(`/api${url}`, {
    method,
    headers: payload === undefined ? {} : { "content-type": "application/json" },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  return { status: res.status, data: await res.json() };
}

async function start(args: Record<string, unknown>): Promise<string> {
  const r = await tool("work_start", { agent: "Claude Desktop", intent: "prova", ...args });
  assert.ok(!r.isError, r.content[0]!.text);
  return r.structuredContent!.workId as string;
}

const done = (workId: string) => tool("work_done", { workId, summary: "fatto" });

// un progetto con due storie collegate alla Bibbia e una storia senza progetto
const project = await core.createProject({ name: "Sessioni", brief: "prova" });
const linkedA = (await core.createStory({ request: "A", projectId: project.id })).id;
const linkedB = (await core.createStory({ request: "B", projectId: project.id })).id;
for (const id of [linkedA, linkedB])
  await core.updateStory(id, (s) => {
    s.projectLinks.enabled = true;
  });
const loose = (await core.createStory({ request: "Senza progetto" })).id;

test("ambiti annidati: la storia dentro il progetto, la sezione dentro la storia", async () => {
  const w = await start({ storyId: loose, sections: ["characters"] });
  assert.match((await tool("work_start", { storyId: loose, sections: ["all"], intent: "altro" })).content[0]!.text, /\(«[^»]+» · Personaggi\): in modifica da Claude Desktop/);
  const plot = await start({ storyId: loose, sections: ["plot"] });
  await done(plot);
  await done(w);

  const whole = await start({ projectId: project.id, sections: ["all"] });
  assert.equal((await tool("work_start", { storyId: linkedA, sections: ["plot"], intent: "altro" })).isError, true);
  await done(whole);
});

test("Bibbia condivisa: i personaggi di due storie collegate sono gli stessi", async () => {
  const a = await start({ storyId: linkedA, sections: ["characters"] });
  const conflict = await tool("work_start", { storyId: linkedB, sections: ["characters"], intent: "altro" });
  assert.equal(conflict.isError, true);
  // la trama di B non passa dalla Bibbia
  const b = await start({ storyId: linkedB, sections: ["plot"] });
  await done(b);
  await done(a);
});

test("chi scrive dall'esterno apre una sessione, che si allarga da sola sulle sezioni libere", async () => {
  const refused = await tool("cast_upsert", { storyId: loose, characters: [{ name: "Lia", visual: "girl" }] });
  assert.equal(refused.isError, true);
  assert.match(refused.content[0]!.text, /work_start/);
  // leggere non chiede niente
  assert.ok(!(await tool("story_get", { storyId: loose })).isError);

  const w = await start({ storyId: loose, sections: ["plot"] });
  const ok = await tool("cast_upsert", { storyId: loose, characters: [{ name: "Lia", visual: "girl" }], workId: w });
  assert.ok(!ok.isError, ok.content[0]!.text);
  assert.match(ok.content.at(-1)!.text, /allargata a: .*Personaggi/);
  assert.ok(work.getLease(w)!.labels.some((l) => l.includes("Personaggi")));
  await done(w);
});

test("le modifiche a mano si fermano con 423 sulle sezioni occupate, e passano sulle altre", async () => {
  const w = await start({ storyId: loose, sections: ["characters"] });
  const blocked = await rest("POST", `/stories/${loose}/cast`, { characters: [{ name: "Ugo", visual: "old man" }] });
  assert.equal(blocked.status, 423);
  assert.match(blocked.data.error, /Claude Desktop/);
  assert.equal(blocked.data.work.id, w);
  assert.notEqual((await rest("PATCH", `/stories/${loose}`, { title: "Nuovo titolo" })).status, 423);
  assert.equal((await rest("GET", `/stories/${loose}`)).status, 200);
  await done(w);
  assert.notEqual((await rest("POST", `/stories/${loose}/cast`, { characters: [{ name: "Ugo", visual: "old man" }] })).status, 423);
});

test("l'agent della web app si ferma sulle sezioni di un agent esterno", async () => {
  const w = await start({ storyId: linkedA, sections: ["characters"] });
  const chat = (await rest("POST", "/chats", { projectId: project.id, section: "general", model: "faux/faux-1" })).data;
  faux.setResponses([
    fauxAssistantMessage([fauxToolCall("cast_upsert", { storyId: linkedA, characters: [{ name: "Ugo", visual: "old man" }] })], { stopReason: "toolUse" }),
    fauxAssistantMessage([fauxText("Claude Desktop sta lavorando sui personaggi.")]),
  ]);
  const idle = new Promise<void>((resolve) => {
    const off = subscribe((e) => {
      if (e.type === "chat" && e.chatId === chat.meta.id && (e.event as { kind: string }).kind === "idle") (off(), resolve());
    });
  });
  await rest("POST", `/chats/${chat.meta.id}/messages`, { text: "aggiungi Ugo", view: { storyId: linkedA, section: "characters" } });
  await idle;
  const v = (await rest("GET", `/chats/${chat.meta.id}`)).data;
  const call = v.transcript[1].tools.find((t: { name: string }) => t.name === "cast_upsert");
  assert.equal(call.isError, true);
  assert.match(call.text, /Bloccato: .*in modifica da Claude Desktop/);
  assert.ok(!(await core.loadStory(linkedA)).characters.some((c) => c.name === "Ugo"));
  // a fine risposta l'agent della web app non tiene niente
  assert.ok(!work.activeLeases().some((l) => l.kind === "chat"));
  await done(w);
});

test("revoca dalla web app: la chiamata dopo si ferma e le sezioni tornano libere", async () => {
  const w = await start({ storyId: loose, sections: ["characters"] });
  assert.equal((await rest("POST", `/work/${w}/revoke`)).status, 200);
  const after = await tool("cast_upsert", { storyId: loose, characters: [{ name: "Bea", visual: "woman" }], workId: w });
  assert.equal(after.isError, true);
  assert.match(after.content[0]!.text, /tolto la sessione/);
  assert.notEqual((await rest("POST", `/stories/${loose}/cast`, { characters: [{ name: "Bea", visual: "woman" }] })).status, 423);
});

test("scadenza dopo un quarto d'ora senza chiamate", async () => {
  const w = await start({ storyId: loose, sections: ["plot"] });
  const events: string[] = [];
  const off = subscribe((e) => e.type === "work" && e.lease.id === w && events.push(e.action));
  const real = Date.now();
  // ogni chiamata la tiene viva
  work.setClock(() => real + 14 * 60_000);
  assert.ok(!(await tool("story_get", { storyId: loose, workId: w })).isError);
  work.setClock(() => real + 30 * 60_000);
  work.sweep();
  off();
  work.setClock(() => Date.now());
  assert.deepEqual(events, ["expired"]);
  assert.match((await tool("story_get", { storyId: loose, workId: w })).content[0]!.text, /scaduta/);
});

test("work_done: riassunto per l'utente, sezioni libere, sessioni salvate su disco", async () => {
  const w = await start({ storyId: loose, sections: ["plot", "characters"] });
  const saved = JSON.parse(readFileSync(path.join(dataDir, "work-sessions.json"), "utf8")) as { leases: { id: string; status: string }[] };
  assert.equal(saved.leases.find((l) => l.id === w)?.status, "active");

  let summary: string | undefined;
  const off = subscribe((e) => {
    if (e.type === "work" && e.action === "done" && e.lease.id === w) summary = e.lease.summary;
  });
  await tool("work_done", { workId: w, summary: "Scritta la sceneggiatura delle tavole 1-3" });
  off();
  assert.equal(summary, "Scritta la sceneggiatura delle tavole 1-3");
  assert.match((await tool("work_status", {})).content[0]!.text, /Nessuna sessione aperta/);
  assert.ok(existsSync(path.join(dataDir, "work-sessions.json")));
});
