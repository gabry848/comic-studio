/**
 * Disegna le immagini delle card degli stili narrativi proposti, una per stile,
 * in client/public/narrative/<id>.jpg. Spende (circa 0,02 $ a immagine, nel
 * registro della web app): rifà solo quelle che mancano, o quelle passate per id.
 *
 *   npx tsx scripts/narrative-cards.ts            # solo le mancanti
 *   npx tsx scripts/narrative-cards.ts noir diary # rifà queste
 */
import "../server/env.js";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { getEngine, NARRATIVE_CARD_BASE } from "../server/core.js";
import { NARRATIVE_PRESETS } from "../server/presets.js";
import { WEB_ROOT } from "../server/env.js";

// la scena che racconta il tipo di narrazione, in inglese per il modello
const SCENES: Record<string, string> = {
  adventure: "A young explorer with a backpack on a cliff edge at dawn, looking across a misty canyon at a broken rope bridge, a treasure map fluttering in the wind, sense of a great journey ahead, warm sunrise palette.",
  ironic: "A slapstick comedy moment: a smug cat wearing a tiny top hat watches a clumsy waiter slip on a banana peel while carrying a towering cake, exaggerated funny expressions, cartoonish bright colors.",
  noir: "A detective in trench coat and fedora under a lone streetlamp on a rainy night street, long hard shadows, venetian blind light stripes on a wall, high-contrast black and white with a single red accent.",
  poetic: "A girl sitting alone at the end of a quiet wooden pier at dusk, releasing a glowing paper lantern over a perfectly still sea, a few birds in the distance, soft melancholic pastel tones, lots of empty space.",
  shonen: "A determined young hero mid-leap throwing a blazing energy punch, dramatic radial speed lines, manga screentone, dynamic foreshortening, black and white ink with vivid orange energy effects.",
  fairytale: "A little girl holding a lantern walks on a path through an enchanted night forest toward a distant glowing castle, giant mushrooms, a wise owl on a branch, fireflies, storybook wonder, deep blues and golds.",
  diary: "An open notebook diary on a cozy desk under warm lamp light, doodles of hearts and stars, polaroid photos and sticky notes without readable writing, a pen and a cup of tea, intimate and personal mood.",
  thriller: "A dark narrow hallway with a door slightly ajar, a flashlight beam cutting through the darkness, a frightened young woman peeking around the corner, a shadowy shape barely visible at the end, cold suspenseful palette.",
  silent: "A wordless tender scene: an old man and a small round robot sharing one umbrella in the rain on an empty city street at evening, puddles reflecting the lights, muted gentle palette.",
};

const outDir = path.join(WEB_ROOT, "client/public/narrative");
mkdirSync(outDir, { recursive: true });
const only = process.argv.slice(2);
const engine = getEngine();
let spent = 0;

for (const p of NARRATIVE_PRESETS) {
  const file = path.join(outDir, `${p.id}.jpg`);
  if (only.length ? !only.includes(p.id) : existsSync(file)) continue;
  const scene = SCENES[p.id];
  if (!scene) throw new Error(`Manca la scena per ${p.id}`);
  const r = await engine.generate({ prompt: `${NARRATIVE_CARD_BASE}\n\n${scene}`, width: 1024, height: 1280, quality: "medium", refs: [], purpose: "test", meta: { target: `narrative-card:${p.id}` } });
  const png = path.join(outDir, `${p.id}.png`);
  writeFileSync(png, r.images[0]!);
  // card piccole: jpeg a 640 px di larghezza, così il bundle resta leggero
  execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "82", "--resampleWidth", "640", png, "--out", file], { stdio: "ignore" });
  execFileSync("rm", [png]);
  spent += r.costUsd;
  console.log(`${p.id}: ${r.costUsd.toFixed(3)} $`);
}
console.log(`Totale: ${spent.toFixed(3)} $`);
