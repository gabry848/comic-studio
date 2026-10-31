/**
 * Motori a pagamento OpenRouter e xAI con un fetch finto: niente rete, niente
 * spese. Controlla cosa viene chiesto all'API, il formato dell'immagine e il
 * costo registrato; e il listino usato per le stime.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach, test } from "node:test";
import sharp from "sharp";

const dataDir = mkdtempSync(path.join(tmpdir(), "comic-engines-"));
process.env.COMIC_DATA_DIR = dataDir;
process.env.OPENROUTER_API_KEY = "or-test-key";
process.env.XAI_API_KEY = "xai-test-key";
process.env.COMIC_BUDGET_USD = "5";

const core = await import("../src/core.js");
const { nearestAspect } = await import("../src/engines/http.js");

const realFetch = globalThis.fetch;
after(() => rmSync(dataDir, { recursive: true, force: true }));
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** PNG quadrato: il motore lo deve riportare alla misura chiesta. */
const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#c33" } }).png().toBuffer();

function fakeFetch(reply: (url: string, body: any) => unknown, calls: { url: string; body: any }[]) {
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}"));
    calls.push({ url: String(url), body });
    return new Response(JSON.stringify(reply(String(url), body)), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
}

const req = (over: Partial<Parameters<ReturnType<typeof core.getEngine>["generate"]>[0]> = {}) => ({
  prompt: "SCENE: a lighthouse at night",
  width: 1024,
  height: 1536,
  quality: "medium" as const,
  refs: [],
  purpose: "panel" as const,
  meta: { storyId: "story-x", target: "panel:p1" },
  ...over,
});

test("OpenRouter: image_config dal formato, riferimenti nel messaggio, costo vero da usage.cost", async () => {
  const calls: { url: string; body: any }[] = [];
  fakeFetch(() => ({ choices: [{ message: { content: "", images: [{ image_url: { url: `data:image/png;base64,${png.toString("base64")}` } }] } }], usage: { cost: 0.0421 } }), calls);
  const ref = { label: "Image 1: Lia", data: png, mime: "image/png" as const };
  const r = await core.getEngine("openrouter").generate(req({ refs: [ref], model: "google/gemini-3.1-flash-image" }));

  assert.equal(calls.length, 1);
  assert.match(calls[0]!.url, /openrouter\.ai\/api\/v1\/chat\/completions$/);
  const b = calls[0]!.body;
  assert.equal(b.model, "google/gemini-3.1-flash-image");
  assert.deepEqual(b.modalities, ["image", "text"]);
  assert.deepEqual(b.image_config, { aspect_ratio: "2:3", image_size: "1K" });
  assert.equal(b.messages[0].content[1].type, "image_url", "il riferimento va come immagine del messaggio");

  const meta = await sharp(r.images[0]!).metadata();
  assert.deepEqual([meta.width, meta.height], [1024, 1536], "immagine riportata alla misura chiesta");
  assert.equal(r.costUsd, 0.0421);
  const entry = (await core.ledgerEntries()).at(-1)!;
  assert.deepEqual([entry.engine, entry.model, entry.op, entry.costUsd], ["openrouter", "google/gemini-3.1-flash-image", "edit:panel", 0.0421]);
});

test("OpenRouter: un modello solo immagine (FLUX) chiede solo l'immagine; senza costo nella risposta vale la stima", async () => {
  const calls: { url: string; body: any }[] = [];
  fakeFetch(() => ({ choices: [{ message: { images: [{ image_url: `data:image/png;base64,${png.toString("base64")}` }] } }] }), calls);
  const r = await core.getEngine("openrouter").generate(req({ model: "black-forest-labs/flux.2-pro", quality: "high" }));
  assert.deepEqual(calls[0]!.body.modalities, ["image"]);
  assert.equal(calls[0]!.body.image_config.image_size, "2K", "qualità alta = 2K");
  assert.equal(r.costUsd, core.estimateImageCostUsd({ width: 1024, height: 1536, quality: "high", engine: "openrouter", model: "black-forest-labs/flux.2-pro" }));
});

test("OpenRouter: errore del fornitore dentro una risposta 200", async () => {
  fakeFetch(() => ({ error: { code: 400, message: "Request blocked by safety system" } }), []);
  await assert.rejects(core.getEngine("openrouter").generate(req()), /OpenRouter 400: .*moderazione/);
});

test("xAI: generations senza riferimenti, edits con i riferimenti; costo dai tick se c'è", async () => {
  const calls: { url: string; body: any }[] = [];
  fakeFetch((url) => ({ data: [{ b64_json: png.toString("base64") }], ...(url.endsWith("/edits") ? { usage: { cost_in_usd_ticks: 220_000_000 } } : {}) }), calls);
  const xai = core.getEngine("xai");
  const plain = await xai.generate(req({ width: 1536, height: 1024 }));
  assert.match(calls[0]!.url, /api\.x\.ai\/v1\/images\/generations$/);
  assert.equal(calls[0]!.body.model, "grok-imagine-image");
  assert.equal(calls[0]!.body.response_format, "b64_json");
  assert.equal(calls[0]!.body.aspect_ratio, "3:2");
  assert.equal(calls[0]!.body.resolution, "1k");
  assert.equal(plain.costUsd, 0.02, "listino: $0.02 a immagine");

  const ref = { label: "Image 1", data: png, mime: "image/png" as const };
  const edited = await xai.generate(req({ refs: [ref, ref] }));
  assert.match(calls[1]!.url, /\/images\/edits$/);
  assert.equal(calls[1]!.body.images.length, 2);
  assert.ok(Math.abs(edited.costUsd - 0.022) < 1e-9);
});

test("xAI: un campo facoltativo rifiutato si toglie e si riprova", async () => {
  const calls: { url: string; body: any }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    calls.push({ url, body });
    if ("resolution" in body) return new Response(JSON.stringify({ error: "Argument not supported: resolution" }), { status: 400 });
    return new Response(JSON.stringify({ data: [{ b64_json: png.toString("base64") }] }), { status: 200 });
  }) as typeof fetch;
  await core.getEngine("xai").generate(req());
  assert.equal(calls.length, 2);
  assert.ok(!("resolution" in calls[1]!.body));
});

test("listino: stime per motore e modello, gratis in locale, prudenti fuori listino", () => {
  const panel = { width: 1024, height: 1536, quality: "medium" as const, refImages: 3 };
  assert.equal(core.estimateImageCostUsd({ ...panel, engine: "mock" }), 0);
  assert.equal(core.estimateImageCostUsd({ ...panel, engine: "comfyui" }), 0);
  assert.equal(core.estimateImageCostUsd({ ...panel, engine: "xai", model: "grok-imagine-image-2.0" }), 0.04 + 3 * 0.002);
  assert.equal(core.estimateImageCostUsd({ ...panel, engine: "openrouter", model: "google/gemini-3.1-flash-image", quality: "high" }), 0.101 + 3 * 0.0006);
  assert.equal(core.estimateImageCostUsd({ ...panel, engine: "openrouter", model: "nuovo/modello-ignoto" }), 0.1);
  assert.equal(core.imagePrice("openrouter", "nuovo/modello-ignoto"), undefined);
  // GPT Image passato da OpenRouter costa come su OpenAI
  assert.equal(
    core.estimateImageCostUsd({ ...panel, engine: "openrouter", model: "openai/gpt-image-2.5-flare" }),
    core.estimateImageCostUsd({ ...panel, engine: "openai", model: "gpt-image-2.5-flare" }),
  );
  assert.ok(core.estimateImageCostUsd({ ...panel, engine: "openai", model: "gpt-image-1-mini" }) < core.estimateImageCostUsd({ ...panel, engine: "openai", model: "gpt-image-1" }));
  assert.equal(nearestAspect(1360, 2048, ["1:1", "2:3", "3:4", "9:16"]), "2:3");
  assert.equal(nearestAspect(1024, 768, ["1:1", "4:3", "16:9"]), "4:3");
});

test("costo medio vero di un modello dal registro", async () => {
  const h = await core.imageCostHistory("openrouter", "google/gemini-3.1-flash-image");
  assert.deepEqual(h, { count: 1, avgUsd: 0.0421 });
  assert.equal(await core.imageCostHistory("openrouter", "mai/usato"), undefined);
});
