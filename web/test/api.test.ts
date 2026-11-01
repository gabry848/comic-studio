/**
 * Test del servizio web senza rete e senza spese: API REST in-process (Hono),
 * motore immagini mock e faux provider di pi-ai al posto dei modelli veri.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from "@earendil-works/pi-ai";

const dataDir = mkdtempSync(path.join(tmpdir(), "comic-web-"));
process.env.COMIC_WEB_DATA_DIR = dataDir;
process.env.IMAGE_ENGINE = "mock";
process.env.MOCK_DELAY_MS = "5";

const { createApp } = await import("../server/index.js");
const { registerProvider } = await import("../server/agent/models.js");
const { subscribe } = await import("../server/bus.js");
const { ChatSession } = await import("../server/agent/session.js");
const core = await import("../server/core.js");
const { buildTools } = await import("../server/agent/tools.js");
const { STYLE_PRESETS } = await import("../server/presets.js");
const [STYLE_PRESET, OTHER_PRESET] = STYLE_PRESETS.map((p) => p.id);

const app = createApp();
const faux = fauxProvider({ provider: "faux", models: [{ id: "faux-1", reasoning: false }] });
registerProvider(faux.provider);
const MODEL = "faux/faux-1";

after(() => rmSync(dataDir, { recursive: true, force: true }));

async function api<T = any>(method: string, url: string, payload?: unknown): Promise<T> {
  const res = await app.request(`/api${url}`, {
    method,
    headers: payload === undefined ? {} : { "content-type": "application/json" },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`${method} ${url} → ${res.status}: ${JSON.stringify(data)}`);
  return data as T;
}

/** Aspetta che la chat torni inattiva (evento "idle" sul bus). */
function idle(chatId: string, timeoutMs = 10_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => (off(), reject(new Error("timeout chat"))), timeoutMs);
    const off = subscribe((e) => {
      if (e.type === "chat" && e.chatId === chatId && (e.event as { kind: string }).kind === "idle") {
        clearTimeout(t);
        off();
        resolve();
      }
    });
  });
}

let projectId = "";
let storyId = "";

before(async () => {
  projectId = (await api("POST", "/projects", { name: "Il faro", brief: "storie brevi" })).id;
  storyId = (await api("POST", `/projects/${projectId}/stories`, { request: "un faro che si riaccende" })).id;
  await api("PATCH", `/stories/${storyId}`, { style: { name: "Ligne claire", kind: "cartoon", basePrompt: "clean lines" } });
});

test("REST: progetto, cast, upload, immagini, libreria", async () => {
  const p = await api("GET", `/projects/${projectId}`);
  assert.equal(p.stories[0].id, storyId);

  await api("POST", `/stories/${storyId}/cast`, { characters: [{ name: "Lia", visual: "girl, red coat" }] });
  const form = new FormData();
  const png = await (await import("sharp")).default({ create: { width: 32, height: 32, channels: 3, background: "#036" } }).png().toBuffer();
  form.append("file", new File([new Uint8Array(png)], "lia.png", { type: "image/png" }));
  const up = await app.request(`/api/stories/${storyId}/cast/character/lia/uploads`, { method: "POST", body: form });
  assert.equal(up.status, 200);
  const version = await up.json();

  const img = await app.request(`/api/stories/${storyId}/image?file=${encodeURIComponent(version.file)}&max=128`);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get("content-type"), "image/jpeg");
  const bad = await app.request(`/api/stories/${storyId}/image?file=${encodeURIComponent("../../etc/passwd")}`);
  assert.equal(bad.status, 400);

  await api("POST", `/stories/${storyId}/design`, { characterIds: ["lia"], variants: 1 });
  await core.waitForIdle(storyId, 10_000);
  const { story } = await api("GET", `/stories/${storyId}`);
  assert.equal(story.characters[0].sheet.candidates.length, 1);

  const t = await api("POST", "/library/publish", { storyId, kind: "character", entityId: "lia" });
  const lib = await api("GET", "/library?kind=character");
  assert.equal(lib[0].id, t.id);
  const notFound = await app.request("/api/stories/nope_000000");
  assert.equal(notFound.status, 404);
});

test("REST: la storia dice quali immagini sono da aggiornare e perché", async () => {
  // progetto a parte: gli altri test contano le storie del progetto comune
  const pid = (await api("POST", "/projects", { name: "Impronte", brief: "" })).id;
  const sid = (await api("POST", `/projects/${pid}/stories`, { request: "impronte" })).id;
  await api("PATCH", `/stories/${sid}`, { style: { name: "Ligne claire", kind: "cartoon", basePrompt: "clean lines" } });
  await api("POST", `/stories/${sid}/cast`, { characters: [{ name: "Ivo", description: "Un pescatore", visual: "old fisherman" }] });
  await api("POST", `/stories/${sid}/design`, { characterIds: ["ivo"], variants: 1 });
  await core.waitForIdle(sid, 10_000);
  assert.deepEqual((await api("GET", `/stories/${sid}`)).outdated.characters, {});

  await api("POST", `/stories/${sid}/cast`, { characters: [{ id: "ivo", name: "Ivo", description: "Un vecchio pescatore" }] });
  assert.deepEqual((await api("GET", `/stories/${sid}`)).outdated.characters, {}, "la descrizione per l'autore non conta");
  await api("POST", `/stories/${sid}/cast`, { characters: [{ id: "ivo", name: "Ivo", visual: "old fisherman, yellow raincoat" }] });
  const { outdated } = await api("GET", `/stories/${sid}`);
  assert.deepEqual(outdated.characters.ivo.reasons.map((r: { text: string }) => r.text), ["Nome, aspetto, vestito o carattere sono cambiati"]);
});

test("REST e agente: impatto prima di cambiare, va bene così, ridisegno e avviso dopo un tool", async () => {
  const pid = (await api("POST", "/projects", { name: "Impatto", brief: "" })).id;
  const sid = (await api("POST", `/projects/${pid}/stories`, { request: "impatto" })).id;
  await api("POST", `/stories/${sid}/style/preset`, { presetId: STYLE_PRESET });
  await api("POST", `/stories/${sid}/cast`, { characters: [{ name: "Ivo", visual: "old fisherman" }] });
  await api("POST", `/stories/${sid}/design`, { characterIds: ["ivo"], variants: 2 });
  await core.waitForIdle(sid, 10_000);
  let { story } = await api("GET", `/stories/${sid}`);
  const [v1, v2] = story.characters[0].sheet.candidates.map((v: { id: string }) => v.id);
  await api("POST", `/stories/${sid}/design/approve`, { kind: "character", id: "ivo", imageId: v1 });
  await api("POST", `/stories/${sid}/script`, { pages: [{ panels: [{ description: "Ivo fishing", characters: [{ characterId: "ivo" }] }, { description: "sea" }] }] });
  await api("POST", `/stories/${sid}/production`, {});
  await core.waitForIdle(sid, 10_000);

  // anteprime: niente viene salvato
  const approve = await api("POST", `/stories/${sid}/impact`, { type: "approve", kind: "character", id: "ivo", imageId: v2 });
  assert.equal(approve.text, "1 vignetta");
  const preset = await api("POST", `/stories/${sid}/impact`, { type: "style-preset", presetId: OTHER_PRESET });
  assert.equal(preset.text, "1 model sheet e 2 vignette");
  ({ story } = await api("GET", `/stories/${sid}`));
  assert.equal(story.characters[0].sheet.approvedId, v1);
  assert.equal(story.style.preset, STYLE_PRESET);

  // dopo un tool l'agente sa cosa è rimasto indietro
  const ctx = { attachment: () => ({ file: "", name: "" }), gate: () => ({ wait: false }), delegate: async () => "", confirm: async () => true };
  const [upsert] = buildTools(["cast_upsert"], ctx);
  const res = await upsert!.execute("t1", { storyId: sid, characters: [{ id: "ivo", name: "Ivo", visual: "old fisherman, yellow raincoat" }] }, undefined as never);
  const text = (res.content[0] as { text: string }).text;
  assert.match(text, /Da aggiornare dopo questa modifica: 1 model sheet e 1 vignetta/);
  const desc = await upsert!.execute("t2", { storyId: sid, characters: [{ id: "ivo", name: "Ivo", description: "Un pescatore" }] }, undefined as never);
  assert.doesNotMatch((desc.content[0] as { text: string }).text, /Da aggiornare/, "una nota per l'autore non fa invecchiare niente");

  let sum = await api("GET", `/stories/${sid}/outdated`);
  assert.equal(sum.text, "1 model sheet e 1 vignetta");
  assert.equal(sum.waiting, 1);
  await api("POST", `/stories/${sid}/outdated/regenerate`, {});
  await core.waitForIdle(sid, 10_000);
  sum = await api("GET", `/stories/${sid}/outdated`);
  assert.deepEqual(sum.items.map((e: { kind: string; ready: boolean }) => `${e.kind}:${e.ready}`), ["panel:true"], "ora la vignetta è pronta");
  await api("POST", `/stories/${sid}/outdated/accept`, {});
  assert.equal((await api("GET", `/stories/${sid}/outdated`)).items.length, 0);
});

test("lettura: le tavole con vignette ridisegnate o scelte dopo la composizione sono da ricomporre", async () => {
  const pid = (await api("POST", "/projects", { name: "Ricomporre", brief: "" })).id;
  const sid = (await api("POST", `/projects/${pid}/stories`, { request: "ricomporre" })).id;
  await api("POST", `/stories/${sid}/style/preset`, { presetId: STYLE_PRESET });
  await api("POST", `/stories/${sid}/script`, { pages: [{ panels: [{ description: "sea" }, { description: "boat" }] }, { panels: [{ description: "harbor" }] }] });
  await api("POST", `/stories/${sid}/production`, {});
  await core.waitForIdle(sid, 10_000);
  await api("POST", `/stories/${sid}/render`, {});
  let view = await api("GET", `/stories/${sid}`);
  assert.deepEqual(view.stalePages, []);
  assert.equal(view.story.pages[0].renderedFrom.length, 2);

  const panel = view.story.panels.find((p: { page: number }) => p.page === 1);
  const old = panel.versions.at(-1).id;
  await api("POST", `/stories/${sid}/panels/${panel.id}/regenerate`, {});
  await core.waitForIdle(sid, 10_000);
  view = await api("GET", `/stories/${sid}`);
  assert.deepEqual(view.stalePages, [1], "solo la tavola con la vignetta ridisegnata");

  const before = view.story.pages[0].renderedAt;
  const [r] = await api("POST", `/stories/${sid}/render`, { pages: [1] });
  assert.equal(r.page, 1);
  view = await api("GET", `/stories/${sid}`);
  assert.deepEqual(view.stalePages, []);
  assert.notEqual(view.story.pages[0].renderedAt, before, "la data della composizione cambia l'URL dell'immagine nel lettore");

  // tornare alla versione di prima conta come immagine cambiata
  await api("PATCH", `/stories/${sid}/panels/${panel.id}`, { selectedVersionId: old });
  assert.deepEqual((await api("GET", `/stories/${sid}`)).stalePages, [1]);
});

test("modelli: il faux provider compare nell'elenco", async () => {
  const m = await api("GET", "/chats/models");
  assert.ok(m.providers.some((p: { provider: string }) => p.provider === "faux"));
});

test("chat per parti: il gate ferma la corsa", async () => {
  const chat = await api("POST", "/chats", { projectId, section: "general", model: MODEL });
  faux.setResponses([
    fauxAssistantMessage([fauxToolCall("cast_upsert", { storyId, characters: [{ name: "Ugo", visual: "old man" }] })], { stopReason: "toolUse" }),
    fauxAssistantMessage([fauxToolCall("gate", { type: "cast", storyId, message: "Approva le model sheet" })], { stopReason: "toolUse" }),
    fauxAssistantMessage([fauxText("non dovrebbe arrivare qui")]),
  ]);
  const done = idle(chat.meta.id);
  await api("POST", `/chats/${chat.meta.id}/messages`, { text: "aggiungi Ugo", view: { storyId, section: "characters" } });
  await done;
  const v = await api("GET", `/chats/${chat.meta.id}`);
  assert.equal(v.meta.pendingGate?.type, "cast");
  assert.equal(faux.getPendingResponseCount(), 1, "dopo il gate niente altre richieste al modello");
  assert.equal(v.transcript[0].text, "aggiungi Ugo", "il blocco di contesto non si vede");
  assert.ok(v.transcript[1].tools.some((t: { name: string }) => t.name === "cast_upsert"));
  const { story } = await api("GET", `/stories/${storyId}`);
  assert.ok(story.characters.some((c: { name: string }) => c.name === "Ugo"));
});

test("chat autonoma: decide al gate e rispetta il tetto di spesa", async () => {
  await api("PUT", "/settings", { budget: { autopilotRunUsd: 0.0001 } });
  const chat = await api("POST", "/chats", { projectId, section: "general", model: MODEL, autonomous: true });
  faux.setResponses([
    fauxAssistantMessage([fauxToolCall("gate", { type: "pitch", storyId, message: "scegli" })], { stopReason: "toolUse" }),
    // motore a pagamento esplicito: deve essere bloccato prima di partire
    fauxAssistantMessage([fauxToolCall("design_generate", { storyId, characterIds: ["lia"], engine: "openai" })], { stopReason: "toolUse" }),
    fauxAssistantMessage([fauxText("Mi fermo: serve alzare il tetto.")]),
  ]);
  const done = idle(chat.meta.id);
  await api("POST", `/chats/${chat.meta.id}/messages`, { text: "fai tu", view: { storyId } });
  await done;
  const v = await api("GET", `/chats/${chat.meta.id}`);
  assert.equal(v.meta.pendingGate, undefined);
  const tools = v.transcript.flatMap((m: { tools: { name: string; isError?: boolean; text?: string }[] }) => m.tools);
  const blocked = tools.find((t: { name: string }) => t.name === "design_generate");
  assert.ok(blocked?.isError, "design_generate bloccato");
  assert.match(blocked.text, /tetto/);
  assert.equal(core.listJobs(storyId).filter((j) => j.engine === "openai").length, 0, "nessuna generazione a pagamento");
  assert.equal(v.transcript.at(-1).text, "Mi fermo: serve alzare il tetto.");
  await api("PUT", "/settings", { budget: { autopilotRunUsd: 3 } });
});

test("delega: il sub-agent lavora con i suoi tool e riassume", async () => {
  const chat = await api("POST", "/chats", { projectId, section: "general", model: MODEL, autonomous: true });
  const pitch = { title: "Luce", logline: "Un faro torna a vivere", premise: "p", setting: "costa" };
  faux.setResponses([
    fauxAssistantMessage([fauxToolCall("delegate", { role: "pitch-writer", task: `storyId=${storyId}: scrivi un pitch` })], { stopReason: "toolUse" }),
    fauxAssistantMessage([fauxToolCall("pitches_add", { storyId, pitches: [pitch] })], { stopReason: "toolUse" }),
    fauxAssistantMessage([fauxText("Scritto 1 pitch: Luce.")]),
    fauxAssistantMessage([fauxText("Il soggettista ha scritto «Luce».")]),
  ]);
  const done = idle(chat.meta.id);
  await api("POST", `/chats/${chat.meta.id}/messages`, { text: "proponi un soggetto", view: { storyId } });
  await done;
  const { story } = await api("GET", `/stories/${storyId}`);
  assert.equal(story.pitches.at(-1).title, "Luce");
  const v = await api("GET", `/chats/${chat.meta.id}`);
  const del = v.transcript[1].tools.find((t: { name: string }) => t.name === "delegate");
  assert.match(del.text, /Scritto 1 pitch/);
  assert.equal(v.transcript.at(-1).text, "Il soggettista ha scritto «Luce».");
});

test("la chat si riprende dal disco con la sua conversazione", async () => {
  const list = await api("GET", `/chats?projectId=${projectId}`);
  assert.ok(list.length >= 3);
  const again = await api("POST", "/chats", { projectId, section: "general", reuse: true, model: MODEL });
  assert.equal(again.meta.id, list[0].id);
});

test("allegati: l'immagine arriva all'agent e diventa riferimento del personaggio", async () => {
  const sharp = (await import("sharp")).default;
  const chat = await api("POST", "/chats", { projectId, storyId, section: "characters", model: MODEL });
  const form = new FormData();
  const png = await sharp({ create: { width: 40, height: 40, channels: 3, background: "#a33" } }).png().toBuffer();
  form.append("file", new File([new Uint8Array(png)], "foto.png", { type: "image/png" }));
  const res = await app.request(`/api/chats/${chat.meta.id}/attachments`, { method: "POST", body: form });
  assert.equal(res.status, 200);
  const att = await res.json();
  assert.match(att.id, /^att_[a-f0-9]{8}$/);
  const before = (await api("GET", `/stories/${storyId}`)).story.characters.find((c: { id: string }) => c.id === "lia").uploads.length;

  faux.setResponses([
    fauxAssistantMessage([fauxToolCall("reference_add", { storyId, kind: "character", id: "lia", attachmentIds: [att.id] })], { stopReason: "toolUse" }),
    fauxAssistantMessage([fauxText("Salvata come riferimento di Lia.")]),
  ]);
  const done = idle(chat.meta.id);
  await api("POST", `/chats/${chat.meta.id}/messages`, { text: "usa questa foto per Lia", view: { storyId, section: "characters" }, attachments: [att.id] });
  await done;

  const lia = (await api("GET", `/stories/${storyId}`)).story.characters.find((c: { id: string }) => c.id === "lia");
  assert.equal(lia.uploads.length, before + 1);
  const v = await api("GET", `/chats/${chat.meta.id}`);
  assert.deepEqual(v.transcript[0].attachments, [att.id]);
  assert.equal(v.transcript[0].text, "usa questa foto per Lia");
  const thumb = await app.request(`/api/chats/${chat.meta.id}/attachments/${att.id}?max=100`);
  assert.equal(thumb.headers.get("content-type"), "image/jpeg");
  const unknown = await app.request(`/api/chats/${chat.meta.id}/messages`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "x", attachments: ["att_00000000"] }),
  });
  assert.equal(unknown.status, 404);
});

test("modelli OpenAI: solo la famiglia GPT-6.1", async () => {
  const m = await api("GET", "/chats/models");
  const openai = m.providers.find((p: { provider: string }) => p.provider === "openai");
  assert.ok(openai.models.every((x: { id: string }) => x.id.startsWith("gpt-6.1-")));
  assert.ok(openai.models.some((x: { id: string }) => x.id === "gpt-6.1-terra"));
});

test("eliminare un personaggio dalla sua schermata", async () => {
  await api("POST", `/stories/${storyId}/cast`, { characters: [{ name: "Temp", visual: "x" }] });
  await api("DELETE", `/stories/${storyId}/cast/character/temp`);
  const { story } = await api("GET", `/stories/${storyId}`);
  assert.ok(!story.characters.some((c: { id: string }) => c.id === "temp"));
  const again = await app.request(`/api/stories/${storyId}/cast/character/temp`, { method: "DELETE" });
  assert.equal(again.status, 404);
});

test("chat: una corsa interrotta da un riavvio del server riparte da sola", async () => {
  // una chat salvata a metà: l'agent aveva chiamato un tool che non ha mai finito
  const base = await api("POST", "/chats", { projectId, storyId, section: "production", model: MODEL });
  const id = "chat_" + "0badc0de";
  const file = path.join(dataDir, "chats", `${id}.json`);
  const saved = JSON.parse(await fs.readFile(path.join(dataDir, "chats", `${base.meta.id}.json`), "utf8"));
  saved.meta = { ...saved.meta, id, runStartedAt: new Date().toISOString() };
  saved.messages = [
    ...saved.messages,
    { role: "user", content: "approvale tutte", timestamp: Date.now() },
    {
      role: "assistant",
      content: [{ type: "toolCall", id: "call_1", name: "story_get", arguments: { storyId } }],
      stopReason: "toolUse",
      api: "faux",
      provider: "faux",
      model: "faux-1",
      usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
      timestamp: Date.now(),
    },
  ];
  await fs.writeFile(file, JSON.stringify(saved));

  faux.setResponses([fauxAssistantMessage([fauxText("Ripreso e finito.")])]);
  const done = idle(id, 15_000);
  assert.equal(await ChatSession.resumeAll(), 1);
  await done;
  const v = await api("GET", `/chats/${id}`);
  assert.equal(v.running, false);
  assert.equal(v.transcript.at(-1).text, "Ripreso e finito.");
  const tool = v.transcript.flatMap((m: { tools: { id: string; isError?: boolean; text?: string }[] }) => m.tools).find((t: { id: string }) => t.id === "call_1");
  assert.equal(tool.isError, true);
  assert.match(tool.text, /server si è riavviato/);
  assert.equal(v.meta.runStartedAt, undefined, "a corsa finita il segno si toglie");
  assert.equal(await ChatSession.resumeAll(), 0, "niente da riprendere una seconda volta");
});

test("chat: lo stream chiuso dal provider come \"aborted\" viene ripreso", async () => {
  const chat = await api("POST", "/chats", { projectId, storyId, section: "production", model: MODEL });
  faux.setResponses([
    fauxAssistantMessage([], { stopReason: "aborted", errorMessage: "OpenAI Responses stream ended before a terminal response event" }),
    fauxAssistantMessage([fauxText("Fatto.")]),
  ]);
  const done = idle(chat.meta.id, 15_000);
  await api("POST", `/chats/${chat.meta.id}/messages`, { text: "approvale tutte insieme", view: { storyId, section: "production" } });
  await done;
  const v = await api("GET", `/chats/${chat.meta.id}`);
  assert.equal(v.transcript.at(-1).text, "Fatto.");
});

test("guardaroba dalla chat: risposta interrotta ripresa da sola e vestito disegnato subito", async () => {
  await api("POST", `/stories/${storyId}/design`, { characterIds: ["lia"], variants: 1, autoApprove: true });
  await core.waitForIdle(storyId, 10_000);
  const chat = await api("POST", "/chats", { projectId, storyId, section: "characters", model: MODEL });
  faux.setResponses([
    fauxAssistantMessage([fauxToolCall("outfit_upsert", { storyId, characterId: "lia", name: "Vestito da sera", description: "Un abito blu", visual: "long navy evening dress" })], { stopReason: "toolUse" }),
    // la risposta successiva si interrompe come è successo con OpenAI: la sessione deve riprendere da sola
    fauxAssistantMessage([], { stopReason: "error", errorMessage: "OpenAI Responses stream ended before a terminal response event" }),
    fauxAssistantMessage([fauxText("Ho aggiunto il vestito da sera e lo sto disegnando.")]),
  ]);
  const events: string[] = [];
  const off = subscribe((e) => {
    if (e.type === "chat" && e.chatId === chat.meta.id) events.push((e.event as { kind: string }).kind);
  });
  const done = idle(chat.meta.id, 15_000);
  await api("POST", `/chats/${chat.meta.id}/messages`, { text: "Aggiungi un vestito da sera a Lia", view: { storyId, section: "characters", entityKind: "character", entityId: "lia" } });
  await done;
  off();
  assert.ok(events.includes("retry"), "la risposta interrotta viene ritentata");
  assert.equal(events.filter((k) => k === "idle").length, 1, "un solo idle, alla fine della corsa");
  const v = await api("GET", `/chats/${chat.meta.id}`);
  assert.equal(v.transcript.at(-1).text, "Ho aggiunto il vestito da sera e lo sto disegnando.");
  assert.ok(!v.transcript.some((m: { error?: string }) => m.error), "il messaggio fallito non resta nella conversazione");
  await core.waitForIdle(storyId, 10_000);
  const lia = (await api("GET", `/stories/${storyId}`)).story.characters.find((c: { id: string }) => c.id === "lia");
  const outfit = lia.outfits.find((o: { name: string }) => o.name === "Vestito da sera");
  assert.equal(outfit.image.status, "approved", "il vestito è stato disegnato nello stesso passo");
});

test("viste dei luoghi: dalla chat, caricate, riordinate, nelle vignette e nella libreria", async () => {
  const faroOf = async (sid = storyId) => (await api("GET", `/stories/${sid}`)).story.locations.find((l: { id: string }) => l.id === "scogliera");
  const base = `/stories/${storyId}/cast/location/scogliera/views`;
  await api("POST", `/stories/${storyId}/cast`, { locations: [{ name: "Scogliera", visual: "white lighthouse on a cliff" }] });
  await api("POST", `/stories/${storyId}/design`, { locationIds: ["scogliera"], variants: 1, autoApprove: true });
  await core.waitForIdle(storyId, 10_000);

  // dalla chat: la vista nasce e si disegna partendo dall'immagine principale
  const chat = await api("POST", "/chats", { projectId, storyId, section: "locations", model: MODEL });
  faux.setResponses([
    fauxAssistantMessage([fauxToolCall("location_view_upsert", { storyId, locationId: "scogliera", name: "Dall'alto", visual: "bird's-eye view of the cliff" })], { stopReason: "toolUse" }),
    fauxAssistantMessage([fauxText("Sto disegnando la vista dall'alto.")]),
  ]);
  const done = idle(chat.meta.id);
  await api("POST", `/chats/${chat.meta.id}/messages`, { text: "Aggiungi la vista dall'alto", view: { storyId, section: "locations", entityKind: "location", entityId: "scogliera" } });
  await done;
  await core.waitForIdle(storyId, 10_000);
  let faro = await faroOf();
  const above = faro.views[0];
  assert.equal(above.name, "Dall'alto");
  assert.equal(above.image.status, "approved");
  assert.equal(above.image.candidates[0].refs[0], faro.image.candidates[0].file, "parte dall'immagine principale");

  // vista nuova da un'immagine caricata, poi ridisegnata nello stile della storia
  const form = new FormData();
  const png = await (await import("sharp")).default({ create: { width: 32, height: 32, channels: 3, background: "#369" } }).png().toBuffer();
  form.append("file", new File([new Uint8Array(png)], "molo.png", { type: "image/png" }));
  const up = await app.request(`/api${base}/upload`, { method: "POST", body: form });
  assert.equal(up.status, 200);
  const { viewId } = await up.json();
  await api("POST", `${base}/generate`, { viewIds: [viewId] });
  await core.waitForIdle(storyId, 10_000);
  faro = await faroOf();
  let pier = faro.views.find((v: { id: string }) => v.id === viewId);
  assert.equal(pier.name, "Vista 2");
  assert.equal(pier.image.candidates.length, 2);
  assert.ok(pier.image.candidates[1].refs.includes(pier.image.candidates[0].file), "ridisegnata dalla foto caricata");
  assert.equal(pier.image.approvedId, pier.image.candidates[1].id, "l'ultima disegnata è quella in uso");

  // si torna alla foto, si rinomina e si mette per prima
  await api("POST", `${base}/${viewId}/select`, { imageId: pier.image.candidates[0].id });
  await api("POST", base, { id: viewId, name: "Dal molo" });
  await api("POST", `${base}/order`, { ids: [viewId] });
  faro = await faroOf();
  assert.deepEqual(
    faro.views.map((v: { id: string }) => v.id),
    [viewId, above.id],
  );
  pier = faro.views[0];
  assert.equal(pier.name, "Dal molo");
  assert.equal(pier.image.approvedId, pier.image.candidates[0].id);

  // nella libreria la vista viaggia con il luogo, con la sua immagine in uso
  const t = await api("POST", "/library/publish", { storyId, kind: "location", entityId: "scogliera" });
  // in un altro progetto, per non cambiare le copertine di questo
  const elsewhere = (await api("POST", "/projects", { name: "Altrove" })).id;
  const other = (await api("POST", `/projects/${elsewhere}/stories`, { request: "un'altra storia" })).id;
  await api("POST", `/library/${t.id}/use`, { storyId: other });
  const copy = await faroOf(other);
  assert.deepEqual(
    copy.views.map((v: { name: string }) => v.name),
    ["Dal molo", "Dall'alto"],
  );
  assert.equal(copy.views[0].image.status, "approved");
  assert.ok(copy.views[0].image.candidates[0].file.startsWith("locations/scogliera/views/"));

  // togliere una vista: le vignette che la usavano tornano all'immagine principale
  await core.updateStory(storyId, (s) => {
    s.panels.push(core.Panel.parse({ id: "pnl_vista", page: 9, index: 1, description: "the pier at dawn", locationId: "scogliera", locationViewId: viewId }));
  });
  await api("DELETE", `${base}/${viewId}`);
  const { story } = await api("GET", `/stories/${storyId}`);
  assert.equal(story.locations.find((l: { id: string }) => l.id === "scogliera").views.length, 1);
  assert.equal(story.panels.find((p: { id: string }) => p.id === "pnl_vista").locationViewId, undefined);
  await core.updateStory(storyId, (s) => {
    s.panels = s.panels.filter((p) => p.id !== "pnl_vista");
  });
});

test("guardaroba: eliminare un vestito", async () => {
  const { id } = await api("POST", `/stories/${storyId}/cast/character/lia/outfits`, { name: "Da buttare", visual: "old coat" });
  await api("DELETE", `/stories/${storyId}/cast/character/lia/outfits/${id}`);
  const lia = (await api("GET", `/stories/${storyId}`)).story.characters.find((c: { id: string }) => c.id === "lia");
  assert.ok(!lia.outfits.some((o: { id: string }) => o.id === id));
});

test("progetti: copertine dai personaggi e nome dato dalla chat", async () => {
  const list = await api("GET", "/projects");
  const mine = list.find((p: { id: string }) => p.id === projectId);
  assert.ok(mine.covers.length > 0 && mine.covers.length <= 3);
  assert.equal(mine.covers[0].storyId, storyId);
  const { stories } = await api("GET", `/projects/${projectId}`);
  assert.deepEqual(stories[0].covers, mine.covers);

  const fresh = await api("POST", "/projects", { name: "Nuovo progetto" });
  const chat = await api("POST", "/chats", { projectId: fresh.id, section: "general", model: MODEL });
  faux.setResponses([
    fauxAssistantMessage([fauxToolCall("project_update", { name: "Il guardiano", brief: "Un ragazzo eredita un faro." })], { stopReason: "toolUse" }),
    fauxAssistantMessage([fauxText("Fatto.")]),
  ]);
  const done = idle(chat.meta.id);
  await api("POST", `/chats/${chat.meta.id}/messages`, { text: "un ragazzo eredita un faro", view: { section: "general" } });
  await done;
  const { project } = await api("GET", `/projects/${fresh.id}`);
  assert.equal(project.name, "Il guardiano");
  assert.equal(project.brief, "Un ragazzo eredita un faro.");
});

test("chat dei progetti: crea un progetto dall'idea e cambia un altro progetto", async () => {
  const other = await api("POST", "/projects", { name: "Racconti di mare" });
  const chat = await api("POST", "/chats", { section: "projects", model: MODEL });
  assert.equal(chat.meta.projectId, undefined, "la chat della schermata principale non ha un progetto");
  faux.setResponses([
    fauxAssistantMessage([fauxToolCall("project_list", {})], { stopReason: "toolUse" }),
    fauxAssistantMessage([fauxToolCall("project_create", { name: "Il faro", brief: "Un faro che si riaccende.", coverBrief: "an old lighthouse lighting up again at dusk" })], { stopReason: "toolUse" }),
    fauxAssistantMessage([fauxToolCall("project_update", { projectId: other.id, brief: "Storie brevi ambientate sulla costa." })], { stopReason: "toolUse" }),
    fauxAssistantMessage([fauxText("Fatto.")]),
  ]);
  const done = idle(chat.meta.id);
  await api("POST", `/chats/${chat.meta.id}/messages`, { text: "nuovo progetto: un faro che si riaccende", view: { section: "projects" } });
  await done;

  const v = await api("GET", `/chats/${chat.meta.id}`);
  const tools = v.transcript.flatMap((m: { tools: { name: string; isError?: boolean; text?: string }[] }) => m.tools);
  assert.deepEqual(tools.filter((t: { isError?: boolean }) => t.isError), [], "nessun tool fallito");
  assert.match(tools.find((t: { name: string }) => t.name === "project_list").text, /^Progetti \(\d+\)/);
  const created = (await api("GET", "/projects")).find((p: { name: string }) => p.name === "Il faro");
  assert.equal(created?.brief, "Un faro che si riaccende.");
  // il progetto creato dalla chat nasce con la copertina, disegnata dal brief
  assert.match(tools.find((t: { name: string }) => t.name === "project_create").text, /Copertina in disegno/);
  for (let i = 0; i < 100 && (await core.loadProject(created.id)).cover.status !== "approved"; i++) await new Promise((r) => setTimeout(r, 20));
  const drawn = await core.loadProject(created.id);
  assert.equal(drawn.cover.status, "approved");
  assert.equal(drawn.coverSpec?.brief, "an old lighthouse lighting up again at dusk");
  assert.match(drawn.cover.candidates[0]!.prompt, /"Il faro"/);
  assert.equal((await api("GET", `/projects/${other.id}`)).project.brief, "Storie brevi ambientate sulla costa.");

  // il contesto del messaggio porta l'elenco dei progetti con gli id
  const saved = JSON.parse(await fs.readFile(path.join(dataDir, "chats", `${chat.meta.id}.json`), "utf8"));
  assert.match(JSON.stringify(saved.messages.find((m: { role: string }) => m.role === "user").content), new RegExp(`Racconti di mare \\(id ${other.id}`));

  const again = await api("POST", "/chats", { section: "projects", reuse: true, model: MODEL });
  assert.equal(again.meta.id, chat.meta.id, "tornando alla schermata principale si riprende la stessa chat");
});

test("stile grafico: preset da REST e dalla chat", async () => {
  const presets = await api("GET", "/style-presets");
  assert.deepEqual(presets.map((p: { id: string }) => p.id), ["comic", "realistic", "cartoon", "pixel", "manga", "noir", "watercolor", "ligne-claire", "vintage"]);
  const s = (await api("POST", `/projects/${projectId}/stories`, { request: "storia in pixel" })).id;
  const style = await api("POST", `/stories/${s}/style/preset`, { presetId: "pixel" });
  assert.equal(style.preset, "pixel");
  assert.match((await api("GET", `/stories/${s}`)).story.style.basePrompt, /pixel art/);
  await assert.rejects(api("POST", `/stories/${s}/style/preset`, { presetId: "acquarello" }), /non trovato/);

  const chat = await api("POST", "/chats", { projectId, storyId: s, section: "style", model: MODEL });
  faux.setResponses([
    fauxAssistantMessage([fauxToolCall("style_preset_apply", { storyId: s, presetId: "cartoon", notes: "pastel colors" })], { stopReason: "toolUse" }),
    fauxAssistantMessage([fauxText("Fatto.")]),
  ]);
  const done = idle(chat.meta.id);
  await api("POST", `/chats/${chat.meta.id}/messages`, { text: "cartoon ma pastello", view: { storyId: s, section: "style" } });
  await done;
  const after = (await api("GET", `/stories/${s}`)).story.style;
  assert.equal(after.preset, "cartoon");
  assert.match(after.basePrompt, /pastel colors$/);
});

test("stile narrativo: stile proposto copiato, prove per stile, togliere lo stile", async () => {
  const presets = await api("GET", "/narrative-presets");
  assert.ok(presets.length >= 8 && presets.every((p: { voice: string; examples: string[] }) => p.voice && p.examples.length));
  const s = (await api("POST", `/projects/${projectId}/stories`, { request: "storia noir" })).id;

  const n = await api("POST", `/stories/${s}/narrative/preset`, { presetId: "noir" });
  assert.equal(n.preset, "noir");
  assert.equal(n.name, "Noir");
  await assert.rejects(api("POST", `/stories/${s}/narrative/preset`, { presetId: "telenovela" }), /non trovato/);

  // la copia si rifinisce senza toccare lo stile proposto
  await api("PUT", `/stories/${s}/narrative`, { tone: "Cupo ma con speranza" });
  assert.equal((await api("GET", "/narrative-presets")).find((p: { id: string }) => p.id === "noir").tone.startsWith("Cupo, disilluso"), true);

  // la prova va allo stile in uso, e ci resta anche se poi lo stile cambia
  await api("POST", `/stories/${s}/narrative/tests`, { prompt: "litigio", output: "— Vattene." });
  await api("DELETE", `/stories/${s}/narrative`);
  let story = (await api("GET", `/stories/${s}`)).story;
  assert.equal(story.narrativeStyle, undefined);
  assert.deepEqual(story.styleTests.map((t: { styleId: string }) => t.styleId), ["noir"]);

  const chat = await api("POST", "/chats", { projectId, storyId: s, section: "narrative", model: MODEL });
  faux.setResponses([
    fauxAssistantMessage([fauxToolCall("narrative_preset_apply", { storyId: s, presetId: "fairytale" })], { stopReason: "toolUse" }),
    fauxAssistantMessage([fauxText("Fatto.")]),
  ]);
  const done = idle(chat.meta.id);
  await api("POST", `/chats/${chat.meta.id}/messages`, { text: "usa la fiaba", view: { storyId: s, section: "narrative" } });
  await done;
  story = (await api("GET", `/stories/${s}`)).story;
  assert.equal(story.narrativeStyle.preset, "fairytale");
  assert.equal(story.narrativeStyle.tone, presets.find((p: { id: string }) => p.id === "fairytale").tone);
});

test("immagini degli stili tutti suoi: dalla chat, nella libreria, tolte cambiando stile", async () => {
  const s = (await api("POST", `/projects/${projectId}/stories`, { request: "storia di fari" })).id;
  await api("PATCH", `/stories/${s}`, { style: { name: "Il mio tratto", kind: "ink", basePrompt: "loose ink washes" } });
  await api("PUT", `/stories/${s}/narrative`, { name: "Sussurri", tone: "Intimo e sospeso" });

  // dal + della sezione: la chat disegna l'immagine dello stile grafico (prova approvata) e quella dello stile narrativo
  const chat = await api("POST", "/chats", { projectId, storyId: s, section: "general", model: MODEL });
  faux.setResponses([
    fauxAssistantMessage(
      [
        fauxToolCall("style_samples_generate", { storyId: s, subject: "a lighthouse keeper at dawn", approve: true }),
        fauxToolCall("narrative_image_generate", { storyId: s, subject: "a lantern on a still sea at dusk" }),
      ],
      { stopReason: "toolUse" },
    ),
    fauxAssistantMessage([fauxText("Immagini in disegno.")]),
  ]);
  const done = idle(chat.meta.id);
  await api("POST", `/chats/${chat.meta.id}/messages`, { text: "crea le immagini degli stili", view: { storyId: s, section: "general" } });
  await done;
  await core.waitForIdle(s, 10_000);
  let story = (await api("GET", `/stories/${s}`)).story;
  assert.equal(story.styleSamples.approvedId, story.styleSamples.candidates[0].id);
  assert.equal(story.narrativeImage.status, "approved");
  assert.equal(story.narrativeImage.approvedId, story.narrativeImage.candidates[0].id);
  assert.match(story.narrativeImage.candidates[0].prompt, /Vertical comic book card[\s\S]*lantern on a still sea/);

  // nella libreria lo stile narrativo porta con sé la sua immagine
  const t = await api("POST", "/library/publish", { storyId: s, kind: "narrative" });
  const elsewhere = (await api("POST", "/projects", { name: "Altri fari" })).id;
  const other = (await api("POST", `/projects/${elsewhere}/stories`, { request: "un'altra storia" })).id;
  await api("POST", `/library/${t.id}/use`, { storyId: other });
  const copy = (await api("GET", `/stories/${other}`)).story.narrativeImage;
  assert.equal(copy.status, "approved");
  assert.ok(copy.candidates[0].file.startsWith("narrative/"));

  // partire da uno stile proposto (anche lo stesso da cui veniva) toglie l'immagine di quello di prima
  await api("POST", `/stories/${s}/narrative/preset`, { presetId: "noir" });
  story = (await api("GET", `/stories/${s}`)).story;
  assert.equal(story.narrativeImage.candidates.length, 0);
});

test("guardaroba: vestito solo per la versione attuale da REST", async () => {
  await api("POST", `/stories/${storyId}/cast`, { characters: [{ name: "Nora", visual: "woman, red hair" }] });
  await api("POST", `/stories/${storyId}/design`, { characterIds: ["nora"], variants: 1, autoApprove: true });
  await core.waitForIdle(storyId, 10_000);
  const { id } = await api("POST", `/stories/${storyId}/cast/character/nora/outfits`, { name: "Abito da sera", scope: "version" });
  let nora = (await api("GET", `/stories/${storyId}`)).story.characters.find((c: { id: string }) => c.id === "nora");
  const o = nora.outfits.find((x: { id: string }) => x.id === id);
  assert.equal(o.scope, "version");
  assert.deepEqual(o.sheetIds, [nora.sheet.approvedId]);
  assert.ok(nora.outfits.some((x: { baseOf?: string }) => x.baseOf === nora.sheet.approvedId), "il vestito di base della versione è nel guardaroba");
  await api("POST", `/stories/${storyId}/cast/character/nora/outfits`, { id, name: "Abito da sera", scope: "all" });
  nora = (await api("GET", `/stories/${storyId}`)).story.characters.find((c: { id: string }) => c.id === "nora");
  assert.equal(nora.outfits.find((x: { id: string }) => x.id === id).scope, "all");
});

test("copertine: della storia con i personaggi, del progetto da un allegato, nel PDF", async () => {
  const sharp = (await import("sharp")).default;
  const chat = await api("POST", "/chats", { projectId, storyId, section: "general", model: MODEL });
  const form = new FormData();
  const png = await sharp({ create: { width: 40, height: 60, channels: 3, background: "#36c" } }).png().toBuffer();
  form.append("file", new File([new Uint8Array(png)], "idea.png", { type: "image/png" }));
  const att = await (await app.request(`/api/chats/${chat.meta.id}/attachments`, { method: "POST", body: form })).json();

  faux.setResponses([
    fauxAssistantMessage(
      [
        fauxToolCall("cover_generate", { target: "story", storyId, brief: "Lia on the lighthouse at night", characterIds: ["lia"] }),
        fauxToolCall("cover_generate", { target: "project", storyId, brief: "the lighthouse in a storm", attachmentIds: [att.id], title: false }),
      ],
      { stopReason: "toolUse" },
    ),
    fauxAssistantMessage([fauxText("Copertine in disegno.")]),
  ]);
  const done = idle(chat.meta.id);
  await api("POST", `/chats/${chat.meta.id}/messages`, { text: "fai le copertine", view: { section: "general" }, attachments: [att.id] });
  await done;
  await core.waitForIdle(storyId, 10_000);
  for (let i = 0; i < 100 && (await core.loadProject(projectId)).cover.status !== "approved"; i++) await new Promise((r) => setTimeout(r, 20));

  const story = (await api("GET", `/stories/${storyId}`)).story;
  assert.equal(story.cover.status, "approved");
  assert.equal(story.cover.candidates.length, 1);
  assert.equal(story.cover.candidates[0].lettering, "model");
  assert.match(story.cover.candidates[0].prompt, /model sheet|Lia/);
  assert.deepEqual(story.coverSpec.characterIds, ["lia"]);

  const { project, stories } = await api("GET", `/projects/${projectId}`);
  assert.equal(project.cover.status, "approved");
  assert.equal(project.coverSpec.refFiles.length, 1);
  assert.equal(project.cover.candidates[0].lettering, "none");
  assert.match(project.cover.candidates[0].prompt, /AUTHOR REFERENCES/);
  assert.ok(project.image);
  assert.deepEqual(stories[0].covers, [{ storyId, file: story.cover.candidates[0].file, figure: false, cover: true }]);
  const img = await app.request(project.image);
  assert.equal(img.headers.get("content-type"), "image/jpeg");
  const mine = (await api("GET", "/projects")).find((p: { id: string }) => p.id === projectId);
  assert.equal(mine.image, project.image.replace("max=1000", "max=600"));

  // un allegato usato così com'è, poi si torna alla proposta disegnata
  faux.setResponses([
    fauxAssistantMessage([fauxToolCall("cover_set_image", { target: "story", storyId, attachmentId: att.id })], { stopReason: "toolUse" }),
    fauxAssistantMessage([fauxText("Fatto.")]),
  ]);
  const done2 = idle(chat.meta.id);
  await api("POST", `/chats/${chat.meta.id}/messages`, { text: "usa questa come copertina", view: { section: "general" } });
  await done2;
  const after = (await api("GET", `/stories/${storyId}`)).story.cover;
  assert.equal(after.candidates.length, 2);
  assert.equal(after.approvedId, after.candidates[1].id);
  assert.equal(after.candidates[1].engine, "upload");
  await api("POST", `/stories/${storyId}/cover/${after.candidates[0].id}/approve`);
  assert.equal((await api("GET", `/stories/${storyId}`)).story.cover.approvedId, after.candidates[0].id);

  // il PDF parte dalla copertina scelta
  const cover = await core.renderCover(storyId);
  assert.ok(cover.length > 1000);
});

/** Aspetta la domanda sì/no dell'agent (evento "confirm" sul bus). */
function confirmAsked(chatId: string, timeoutMs = 10_000): Promise<{ id: string; title: string }> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => (off(), reject(new Error("timeout conferma"))), timeoutMs);
    const off = subscribe((e) => {
      const ev = e.type === "chat" && e.chatId === chatId ? (e.event as { kind: string; confirm?: { id: string; title: string } }) : undefined;
      if (ev?.kind === "confirm" && ev.confirm) {
        clearTimeout(t);
        off();
        resolve(ev.confirm);
      }
    });
  });
}

test("cestino: l'agent elimina una storia solo dopo il sì, e la si ripristina", async () => {
  const doomed = (await api("POST", `/projects/${projectId}/stories`, { request: "da buttare", title: "Bozza inutile" })).id;
  const chat = await api("POST", "/chats", { projectId, section: "general", model: MODEL, autonomous: true });

  // prima risposta: no → la storia resta
  faux.setResponses([
    fauxAssistantMessage([fauxToolCall("story_trash", { storyId: doomed })], { stopReason: "toolUse" }),
    fauxAssistantMessage([fauxText("Va bene, la lascio.")]),
  ]);
  let asked = confirmAsked(chat.meta.id);
  let done = idle(chat.meta.id);
  await api("POST", `/chats/${chat.meta.id}/messages`, { text: "elimina la bozza", view: {} });
  let q = await asked;
  assert.match(q.title, /Bozza inutile/);
  assert.equal((await api("GET", `/chats/${chat.meta.id}`)).meta.pendingConfirm?.id, q.id, "la domanda resta in attesa anche in modalità autonoma");
  await api("POST", `/chats/${chat.meta.id}/confirm`, { id: q.id, ok: false });
  await done;
  assert.equal((await api("GET", `/stories/${doomed}`)).story.title, "Bozza inutile");

  // seconda: sì → nel cestino, fuori dal progetto
  faux.setResponses([
    fauxAssistantMessage([fauxToolCall("story_trash", { storyId: doomed })], { stopReason: "toolUse" }),
    fauxAssistantMessage([fauxText("Spostata nel cestino.")]),
  ]);
  asked = confirmAsked(chat.meta.id);
  done = idle(chat.meta.id);
  await api("POST", `/chats/${chat.meta.id}/messages`, { text: "sì, eliminala", view: {} });
  q = await asked;
  await api("POST", `/chats/${chat.meta.id}/confirm`, { id: q.id, ok: true });
  await done;
  const v = await api("GET", `/chats/${chat.meta.id}`);
  assert.equal(v.meta.pendingConfirm, undefined);
  const project = await api("GET", `/projects/${projectId}`);
  assert.ok(!project.stories.some((s: { id: string }) => s.id === doomed));
  const [entry] = await api("GET", "/trash");
  assert.equal(entry.itemId, doomed);

  await api("POST", `/trash/${entry.id}/restore`, {});
  assert.ok((await api("GET", `/projects/${projectId}`)).stories.some((s: { id: string }) => s.id === doomed));
});

test("impostazioni: un modello di immagini per ogni motore", async () => {
  await api("PUT", "/settings", { images: { models: { openrouter: "black-forest-labs/flux.2-pro" } } });
  assert.equal(process.env.OPENROUTER_IMAGE_MODEL, "black-forest-labs/flux.2-pro", "il core usa il modello scelto");
  const more = await api("PUT", "/settings", { images: { models: { xai: "grok-imagine-image-2.0" } } });
  assert.equal(more.images.models.openrouter, "black-forest-labs/flux.2-pro", "scegliere il modello di un motore non cancella quello degli altri");
});

test("provider: la chiave resta sul server, se ne vede solo la coda, si toglie", async () => {
  const before = process.env.XAI_API_KEY;
  const key = "xai-test-abcdef123456";
  const list = await api("PUT", "/providers/xai/key", { key });
  assert.ok(!JSON.stringify(list).includes(key), "la chiave non torna al browser");
  const xai = list.find((p: { id: string }) => p.id === "xai");
  assert.equal(xai.source, "app");
  assert.equal(xai.hint, "…3456");
  assert.equal(process.env.XAI_API_KEY, key);
  const mode = (await fs.stat(path.join(dataDir, "secrets.json"))).mode & 0o777;
  assert.equal(mode, 0o600, "leggibile solo dall'utente");
  const chat = await api("GET", "/chats/models");
  assert.equal(chat.providers.find((p: { provider: string }) => p.provider === "xai").configured, true, "la chat la vede subito");

  const after = await api("DELETE", "/providers/xai/key");
  assert.equal(after.find((p: { id: string }) => p.id === "xai").source, before ? "env" : "none");
  assert.equal(process.env.XAI_API_KEY, before, "si torna a quella del .env");
  const bad = await app.request("/api/providers/groq/key", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ key }) });
  assert.equal(bad.status, 400);
});

test("stima delle immagini: per uso e per modello, gratis in locale, fuori listino segnalato", async () => {
  const mock = await api("GET", "/images/estimate?engine=mock");
  assert.equal(mock.paid, false);
  assert.ok(mock.rows.every((r: { usd: number }) => r.usd === 0));

  const xai = await api("GET", "/images/estimate?engine=xai&model=grok-imagine-image&quality=medium&thumbQuality=low");
  assert.equal(xai.priced, true);
  assert.equal(xai.rows.find((r: { id: string }) => r.id === "panel").usd, 0.026, "$0.02 + 3 riferimenti da $0.002");
  assert.equal(xai.rows.find((r: { id: string }) => r.id === "thumb").usd, 0.02);
  assert.ok(xai.sample.usd > 1);

  const unknown = await api("GET", "/images/estimate?engine=openrouter&model=nuovo/ignoto");
  assert.equal(unknown.priced, false);

  const models = await api("GET", "/images/models?engine=openrouter&quality=medium");
  assert.ok(models.models.length > 10, "catalogo OpenRouter di pi-ai");
  const gemini = models.models.find((m: { id: string }) => m.id === "google/gemini-3.1-flash-image");
  assert.ok(gemini.priced && gemini.panelUsd > 0.06 && gemini.refs);
  assert.ok(models.models.some((m: { priced: boolean }) => !m.priced), "modelli senza prezzo di listino segnalati");
});

test("spesa: immagini e chat per progetto, per giorno e per modello", async () => {
  const { recordChatUsage } = await import("../server/usage.js");
  await core.commit({ engine: "openai", model: "gpt-image-2.5-flare", op: "generate:panel", storyId, costUsd: 0.05 });
  await recordChatUsage({ at: new Date().toISOString(), chatId: "chat_0000test", projectId, model: "faux/faux-1", role: "panel-qa", input: 100, output: 50, cacheRead: 0, cacheWrite: 0, costUsd: 0.01 });

  const r = await api("GET", "/spending");
  assert.equal(r.daily.length, 30);
  const p = r.byProject.find((x: { id: string }) => x.id === projectId);
  assert.equal(p.name, "Il faro");
  assert.ok(p.images >= 0.05 && p.chat >= 0.01 && p.imageCount >= 1);
  assert.ok(r.totals.today.usd >= 0.06);
  assert.ok(r.daily.at(-1).images >= 0.05, "oggi è l'ultimo giorno del grafico");
  assert.ok(r.byModel.some((m: { kind: string; model: string }) => m.kind === "image" && m.model === "openai/gpt-image-2.5-flare"));

  const other = await api("GET", "/spending?projectId=nessuno&days=90");
  assert.equal(other.daily.length, 90);
  assert.equal(other.totals.all.usd, 0, "il filtro del progetto vale per tutto");
});

test("impostazioni: salvare una sezione non tocca le altre, null torna al predefinito", async () => {
  await api("PUT", "/settings", { chat: { model: MODEL, effort: "high" }, budget: { autopilotRunUsd: 7, totalUsd: 40 } });
  const s = await api("PUT", "/settings", { images: { lettering: "code" } });
  assert.equal(s.chat.effort, "high", "i default dello schema non sovrascrivono le altre sezioni");
  assert.equal(s.budget.autopilotRunUsd, 7);
  assert.equal(process.env.COMIC_BUDGET_USD, "40");
  const cleared = await api("PUT", "/settings", { chat: { model: null }, budget: { totalUsd: null }, images: { models: { openrouter: null } } });
  assert.equal(cleared.chat.model, undefined, "di nuovo automatico");
  assert.equal(cleared.budget.totalUsd, undefined);
  assert.equal(cleared.images.models.openrouter, undefined);
  assert.notEqual(process.env.COMIC_BUDGET_USD, "40", "torna il tetto del .env o quello predefinito");
  await api("PUT", "/settings", { chat: { effort: "medium" }, budget: { autopilotRunUsd: 3 }, images: { lettering: null } });
});
