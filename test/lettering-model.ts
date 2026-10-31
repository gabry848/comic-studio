/**
 * Prova del lettering disegnato dal modello dentro la vignetta (costa ~0,15 $):
 *   npx tsx test/lettering-model.ts <storyId>
 */
import fs from "node:fs/promises";
import path from "node:path";
import { getConfig } from "../src/config.js";
import { OpenAIEngine } from "../src/engines/openai.js";
import { loadRef } from "../src/images.js";
import { generationSize, slotOf } from "../src/layout.js";
import { panelPackage } from "../src/prompts.js";
import type { Panel } from "../src/schemas.js";
import { loadStory } from "../src/store.js";

const storyId = process.argv[2] ?? "la-luce-di-lia_565d19";
const story = await loadStory(storyId);
const engine = new OpenAIEngine();
const out = path.join(getConfig().dataDir, "lettering-test");
await fs.mkdir(out, { recursive: true });

const byPos = (page: number, index: number) => story.panels.find((p) => p.page === page && p.index === index)!;

// scena inventata con tutti i tipi di testo
const kitchen: Panel = {
  ...byPos(1, 1),
  id: "pnl_test_kitchen",
  size: "wide",
  shot: "medium wide shot",
  description:
    "A warm old Ligurian kitchen at lunchtime. Nonno Enzo, wearing an apron over his sweater, stands at the stove stirring a big pot of bubbling ragù with a wooden spoon and turns around angrily. On the left Lia is caught red-handed, sneaking a piece of bread toward the pot, freezing with a guilty smile.",
  characters: [
    { characterId: "lia", action: "sneaking bread toward the pot, caught red-handed", expression: "guilty smile", position: "left" },
    { characterId: "nonno-enzo", action: "stirring the pot and turning around, pointing the wooden spoon at Lia", expression: "outraged but loving", position: "right" },
  ],
  locationId: undefined,
  continuity: false,
  freeSpace: "top",
  balloons: [
    { type: "caption", text: "Domenica, ore 13.", anchor: "top-left" },
    { type: "shout", speakerId: "nonno-enzo", text: "Non toccare il ragù!", anchor: "top-right" },
    { type: "thought", speakerId: "lia", text: "Solo un assaggino...", anchor: "top-left" },
    { type: "sfx", text: "BLUB BLUB" },
  ],
  versions: [],
  status: "draft",
  extraPrompt: "",
};

const tests: { name: string; panel: Panel; model?: string; quality: "medium" | "high"; aspect?: number }[] = [
  { name: "1-pensiero-flare", panel: byPos(1, 2), quality: "medium" },
  { name: "2-dialogo-flare", panel: byPos(2, 3), quality: "medium" },
  { name: "3-dialogo-sunburst", panel: byPos(2, 3), quality: "high", model: getConfig().openai.pageModel },
  { name: "4-cucina-flare", panel: kitchen, quality: "medium", aspect: 1.5 },
];

let total = 0;
await Promise.all(
  tests.map(async (t) => {
    const slot = slotOf(story, t.panel);
    const size = generationSize(t.aspect ?? (slot ? slot.w / slot.h : 1), 1536);
    const pkg = panelPackage(story, t.panel, { withRefs: true, lettering: "model", ...size });
    const refs = await Promise.all(pkg.refs.map((r) => loadRef(story.id, r.file, r.label)));
    const t0 = Date.now();
    const res = await engine.generate({
      prompt: pkg.prompt,
      ...size,
      quality: t.quality,
      refs,
      model: t.model,
      purpose: "test",
      meta: { storyId: story.id, target: `lettering-test:${t.name}` },
    });
    total += res.costUsd;
    await fs.writeFile(path.join(out, `${t.name}.png`), res.images[0]!);
    await fs.writeFile(path.join(out, `${t.name}.prompt.txt`), pkg.prompt);
    console.log(`${t.name}: ${res.model} ${size.width}x${size.height} refs=${refs.length} $${res.costUsd.toFixed(3)} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }),
);
console.log(`totale $${total.toFixed(3)} → ${out}`);
