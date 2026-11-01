/**
 * Test unitari (gratuiti): npm test
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { costFromUsage, estimateImageCostUsd } from "../src/budget.js";
import { fillPlaceholders } from "../src/engines/comfyui.js";
import { cellToRect, chooseTemplate, generationSize, MAX_PIXELS, MIN_PIXELS, TEMPLATES } from "../src/layout.js";
import { measure, wrapText } from "../src/lettering.js";
import { Story } from "../src/schemas.js";
import opentype from "opentype.js";
import fs from "node:fs";
import path from "node:path";
import { getConfig } from "../src/config.js";

test("generationSize rispetta i vincoli di GPT Image (multipli di 16, area, rapporto)", () => {
  for (const aspect of [0.2, 1 / 3, 0.5, 0.647, 0.75, 1, 1.33, 1.6, 2.4, 3, 5]) {
    for (const longSide of [1024, 1536, 2048]) {
      const { width, height } = generationSize(aspect, longSide);
      assert.equal(width % 16, 0, `w%16 ${aspect}`);
      assert.equal(height % 16, 0, `h%16 ${aspect}`);
      assert.ok(width * height >= MIN_PIXELS, `area minima ${width}x${height}`);
      assert.ok(width * height <= MAX_PIXELS, `area massima ${width}x${height}`);
      const r = width / height;
      assert.ok(r >= 1 / 3 - 0.02 && r <= 3 + 0.02, `rapporto ${r}`);
    }
  }
  // il caso che falliva con OpenAI: vignetta stretta per thumbnail
  const s = generationSize(0.4, 1024);
  assert.ok(s.width * s.height >= MIN_PIXELS);
});

test("i template coprono la tavola senza sovrapposizioni", () => {
  const fmt = { width: 1650, height: 2550, margin: 60, gutter: 28 };
  for (const t of TEMPLATES) {
    const area = t.cells.reduce((a, c) => a + c.w * c.h, 0);
    assert.equal(area, 144, `${t.id} copre la griglia 12x12`);
    const rects = t.cells.map((c) => cellToRect(c, fmt));
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i]!;
        const b = rects[j]!;
        const overlap = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
        assert.ok(!overlap, `${t.id}: celle ${i} e ${j} si sovrappongono`);
      }
    }
  }
});

test("chooseTemplate rispetta i pesi delle vignette", () => {
  assert.equal(chooseTemplate(["splash"]).id, "splash");
  assert.equal(chooseTemplate(["wide", "normal", "normal", "wide"]).id, "1-2-1");
  assert.equal(chooseTemplate(["tall", "normal", "normal"]).id, "tall-left-2");
  assert.equal(chooseTemplate(["wide", "small", "small", "small"]).id, "wide-top-3");
  // tavole d'azione da 8
  assert.equal(chooseTemplate(new Array(8).fill("small")).id, "2-2-2-2");
  assert.equal(chooseTemplate(["small", "small", "small", "normal", "normal", "small", "small", "small"]).id, "3-2-3");
  assert.throws(() => chooseTemplate(new Array(12).fill("small")));
});

test("costi dai token OpenAI", () => {
  const c = costFromUsage({ input_tokens: 57, input_tokens_details: { text_tokens: 57, image_tokens: 0 }, output_tokens: 158 });
  assert.ok(Math.abs(c! - (57 * 5 + 158 * 30) / 1e6) < 1e-9);
  assert.equal(costFromUsage(undefined), undefined);
  const est = estimateImageCostUsd({ width: 1024, height: 1024, quality: "medium", refImages: 2, engine: "openai", model: "gpt-image-2.5-flare" });
  assert.ok(est > 0.01 && est < 0.06, `stima ${est}`);
});

test("segnaposto dei workflow ComfyUI", () => {
  const wf = { "3": { inputs: { seed: "{{seed}}", text: "a {{prompt}} b", w: "{{width}}" } } };
  const out = fillPlaceholders(wf, { seed: 42, prompt: "cat", width: 1024 }) as typeof wf;
  assert.equal(out["3"].inputs.seed as unknown, 42);
  assert.equal(out["3"].inputs.text, "a cat b");
  assert.equal(out["3"].inputs.w as unknown, 1024);
});

test("lettering: misura e a capo con lettere accentate", () => {
  const buf = fs.readFileSync(path.join(getConfig().fontsDir, "ComicNeue-Bold.ttf"));
  const font = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
  const lines = wrapText(font, "PERCHÉ È COSÌ? NON LO SO, MA ANDRÒ A VEDERE!", 30, 200);
  assert.ok(lines.length >= 2);
  for (const l of lines) assert.ok(measure(font, l, 30) <= 200 || !l.includes(" "));
});

test("schema della storia: default sensati", () => {
  const s = Story.parse({ id: "x_aaaaaa", title: "t", request: "r", createdAt: "", updatedAt: "" });
  assert.equal(s.phase, "pitching");
  assert.equal(s.pageFormat.width, 1650);
  assert.equal(s.readingDirection, "ltr");
});

test("lettering del modello: blocco nel prompt con testo esatto e tipi di nuvoletta", async () => {
  const { panelLetteringBlock, panelPackage } = await import("../src/prompts.js");
  const story = Story.parse({
    id: "x_aaaaaa",
    title: "t",
    request: "r",
    createdAt: "",
    updatedAt: "",
    characters: [{ id: "lia", name: "Lia", visual: "curly hair" }],
  });
  const panel = {
    id: "p1", page: 1, index: 1, size: "normal" as const, shot: "", description: "Lia thinks", characters: [], lighting: "", mood: "",
    continuity: false, extraPrompt: "", status: "draft" as const, versions: [],
    balloons: [
      { type: "thought" as const, speakerId: "lia", text: "Perché è così?" },
      { type: "caption" as const, text: "Più tardi." },
    ],
  };
  const block = panelLetteringBlock(story, panel);
  assert.match(block, /THOUGHT balloon of Lia/);
  assert.match(block, /«Perché è così\?»/);
  assert.match(block, /CAPTION box/);
  const withText = panelPackage(story, panel, { withRefs: false, width: 1024, height: 1024, lettering: "model" }).prompt;
  const noText = panelPackage(story, panel, { withRefs: false, width: 1024, height: 1024, lettering: "none" }).prompt;
  assert.match(withText, /LETTERING/);
  assert.doesNotMatch(withText, /Draw NO text/);
  assert.match(noText, /Draw NO text/);
  assert.doesNotMatch(noText, /LETTERING/);
});

test("viste del luogo: la vista scelta guida la vignetta, le altre danno contesto", async () => {
  const { locationViewPackage, panelPackage } = await import("../src/prompts.js");
  const img = (id: string, engine = "mock") => ({ id, file: `locations/porto/${id}.png`, width: 1, height: 1, engine, model: "", quality: "", costUsd: 0, prompt: "", createdAt: "" });
  const view = (id: string, name: string, file?: ReturnType<typeof img>) => ({
    id,
    name,
    visual: `${name} viewpoint`,
    image: file ? { status: "approved", candidates: [file], approvedId: file.id } : undefined,
  });
  const story = Story.parse({
    id: "x_aaaaaa",
    title: "t",
    request: "r",
    createdAt: "",
    updatedAt: "",
    locations: [
      {
        id: "porto",
        name: "Il porto",
        visual: "small harbour",
        image: { status: "approved", candidates: [img("main")], approvedId: "main" },
        views: [view("alto", "Dall'alto", img("alto")), view("vuota", "Senza immagine"), view("molo", "Dal molo", img("molo")), view("faro", "Il faro", img("faro"))],
      },
    ],
  });
  const panel = {
    id: "p1", page: 1, index: 1, size: "normal" as const, shot: "", description: "boats", characters: [], lighting: "", mood: "",
    continuity: false, extraPrompt: "", status: "draft" as const, versions: [], balloons: [], locationId: "porto",
  };
  const opts = { withRefs: true, width: 1024, height: 1024 };
  const chosen = panelPackage(story, { ...panel, locationViewId: "molo" }, opts);
  assert.deepEqual(chosen.refs.map((r) => r.file.split("/").at(-1)), ["molo.png", "main.png", "alto.png", "faro.png"]);
  assert.match(chosen.prompt, /viewpoint "Dal molo", the closest to this panel/);
  // senza vista scelta: prima l'immagine principale, poi le prime viste nell'ordine dell'autore
  const plain = panelPackage(story, panel, opts);
  assert.deepEqual(plain.refs.map((r) => r.file.split("/").at(-1)), ["main.png", "alto.png", "molo.png"]);

  const l = story.locations[0]!;
  const photo = img("foto", "upload");
  const pkg = locationViewPackage(story, l, { ...l.views[1]!, image: { status: "approved", candidates: [photo], approvedId: "foto" } });
  assert.deepEqual(pkg.refs.map((r) => r.file.split("/").at(-1)), ["main.png", "foto.png"]);
  assert.match(pkg.prompt, /Only the camera position changes/);
  assert.match(pkg.prompt, /VIEWPOINT: Senza immagine viewpoint/);
});
