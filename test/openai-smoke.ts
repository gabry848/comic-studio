/**
 * Prova minima del motore OpenAI (costo ~0,03 $):
 *   npx tsx test/openai-smoke.ts
 * 1. verifica chiave e modello  2. generazione low  3. edit con riferimento
 */
import fs from "node:fs/promises";
import path from "node:path";
import { budgetStatus } from "../src/budget.js";
import { getConfig } from "../src/config.js";
import { OpenAIEngine } from "../src/engines/openai.js";

const cfg = getConfig();
const out = path.join(cfg.dataDir, "smoke");
await fs.mkdir(out, { recursive: true });
const engine = new OpenAIEngine();

console.log("1) health:", await engine.health());

const t0 = Date.now();
const gen = await engine.generate({
  prompt:
    "Character model sheet for a comic book: Lia, young woman with long curly brown hair, olive skin, white linen shirt, blue jeans. Front view and side view on plain light-grey background. Clean ligne claire comic style, flat colors. No text.",
  width: 1536,
  height: 1024,
  quality: "low",
  refs: [],
  purpose: "test",
});
await fs.writeFile(path.join(out, "gen.png"), gen.images[0]!);
console.log(`2) generate: ${gen.model} ${gen.width}x${gen.height} $${gen.costUsd.toFixed(4)} in ${((Date.now() - t0) / 1000).toFixed(1)}s usage=${JSON.stringify(gen.usage)}`);

const t1 = Date.now();
const edit = await engine.generate({
  prompt:
    "Create ONE comic book panel. Reference image 1 is the model sheet of Lia: keep her face, curly brown hair and outfit identical. SCENE: Lia stands on a harbor pier at sunset, looking up in surprise at a distant lighthouse that has just turned on. Medium shot, ligne claire comic style, flat colors. No text, no speech balloons, no borders.",
  width: 1024,
  height: 1280,
  quality: "low",
  refs: [{ label: "model sheet of Lia", data: gen.images[0]!, mime: "image/png" }],
  purpose: "test",
});
await fs.writeFile(path.join(out, "edit.png"), edit.images[0]!);
console.log(`3) edit con riferimento: ${edit.model} $${edit.costUsd.toFixed(4)} in ${((Date.now() - t1) / 1000).toFixed(1)}s usage=${JSON.stringify(edit.usage)}`);

console.log("budget:", JSON.stringify(await budgetStatus()));
console.log("immagini in", out);
