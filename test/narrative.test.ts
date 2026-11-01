/**
 * Test di scene, continuità e prompt narrativi (gratuiti): npm test
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { panelPackage } from "../src/prompts.js";
import { Panel, Story } from "../src/schemas.js";
import { readRoleBrief } from "../src/services/stories.js";
import { mergeScenes, validateContinuity, validateRefs } from "../src/services/script.js";

const outfit = (id: string, visual: string) => ({ id, name: id, visual });

function makeStory() {
  return Story.parse({
    id: "x_aaaaaa",
    title: "t",
    request: "r",
    createdAt: "",
    updatedAt: "",
    characters: [
      { id: "maria", name: "Maria", visual: "long dark hair", outfits: [outfit("jeans", "blue jeans and white shirt"), outfit("swim", "blue two-piece swimsuit"), outfit("dress", "black evening dress")] },
      { id: "gab", name: "Gabriele", visual: "short brown hair", outfits: [outfit("polo", "navy polo shirt"), outfit("linen", "white linen shirt")] },
    ],
    locations: [{ id: "deck", name: "Deck", visual: "teak deck" }],
    scenes: [
      { id: "g1-deck", day: 1, time: "afternoon", locationId: "deck", outfits: { maria: "swim", gab: "polo" } },
      { id: "g2-deck", day: 2, time: "night", locationId: "deck", outfits: { maria: "dress", gab: "polo" } },
    ],
  });
}

const panel = (page: number, index: number, extra: Partial<Panel> = {}): Panel =>
  Panel.parse({ id: `p${page}${index}`, page, index, description: "Maria and Gabriele on deck", locationId: "deck", ...extra });

test("continuità: cambio d'abito in scena, giorno nuovo senza didascalia, stesso vestito il giorno dopo", () => {
  const s = makeStory();
  s.panels = [
    panel(1, 1, { sceneId: "g1-deck", characters: [{ characterId: "maria", action: "", expression: "", position: "left" }] }),
    panel(1, 2, { sceneId: "g1-deck", characters: [{ characterId: "maria", action: "", expression: "", position: "left", outfitId: "jeans" }] }),
    panel(2, 1, { sceneId: "g2-deck", characters: [{ characterId: "gab", action: "", expression: "", position: "right" }] }),
    panel(2, 2, {}),
  ];
  s.panels[0]!.characters.push({ characterId: "gab", action: "", expression: "", position: "right" });
  const w = validateContinuity(s).join("\n");
  assert.match(w, /Maria cambia vestito dentro la scena g1-deck/);
  assert.match(w, /inizia il giorno 2 \(scena g2-deck\) senza didascalia/);
  assert.match(w, /Gabriele indossa lo stesso vestito \(polo\) del giorno 1/);
  assert.match(w, /p2\.2: vignetta senza scena/);

  // con la didascalia e un vestito nuovo gli avvisi spariscono
  s.panels[2]!.balloons = [{ type: "caption", text: "Il giorno dopo." }];
  s.scenes[1]!.outfits.gab = "linen";
  const w2 = validateContinuity(s).join("\n");
  assert.doesNotMatch(w2, /senza didascalia/);
  assert.doesNotMatch(w2, /stesso vestito/);
});

test("scene: mergeScenes ordina per giorno e ora e toglie le scene rimosse dalle vignette", () => {
  const s = makeStory();
  s.panels = [panel(1, 1, { sceneId: "g2-deck" })];
  mergeScenes(s, [{ id: "g1-alba", day: 1, time: "dawn" }], ["g2-deck"]);
  assert.deepEqual(s.scenes.map((x) => x.id), ["g1-alba", "g1-deck"]);
  assert.equal(s.panels[0]!.sceneId, undefined);
});

test("prompt della vignetta: vestito e luce dalla scena, beat, recitazione, niente riferimento tra scene diverse", () => {
  const s = makeStory();
  const prev = panel(1, 1, { sceneId: "g1-deck", versions: [{ id: "v1", file: "panels/v1.png", width: 1024, height: 1024, engine: "mock", model: "mock", quality: "low", costUsd: 0, prompt: "", createdAt: "" }], selectedVersionId: "v1" });
  const cur = panel(1, 2, {
    sceneId: "g2-deck",
    beat: "She pretends not to care; the reader sees she does.",
    characters: [
      { characterId: "gab", action: "sits", expression: "lips pressed to hold back a grin", position: "right" },
      { characterId: "maria", action: "holds her cards", expression: "eyes narrowed on his hand", position: "left" },
    ],
  });
  s.panels = [prev, cur];
  const { prompt, refs } = panelPackage(s, cur, { withRefs: true, width: 1024, height: 1024 });
  assert.match(prompt, /Maria: long dark hair Outfit: black evening dress/);
  assert.match(prompt, /TIME: night/);
  assert.match(prompt, /STORY BEAT .*pretends not to care/);
  assert.match(prompt, /face and body language: eyes narrowed on his hand/);
  assert.match(prompt, /ACTING: natural, believable/);
  // da sinistra a destra: Maria (left) prima di Gabriele (right)
  assert.ok(prompt.indexOf("- Maria:") < prompt.indexOf("- Gabriele:"));
  assert.ok(!refs.some((r) => r.label === "previous panel"), "la vignetta di un'altra scena non va passata come riferimento");

  // stessa scena: il riferimento c'è
  cur.sceneId = "g1-deck";
  assert.ok(panelPackage(s, cur, { withRefs: true, width: 1024, height: 1024 }).refs.some((r) => r.label === "previous panel"));
});

test("direzioni: mappa della scena e facing nel prompt, inversione di lato senza gesto segnalata", () => {
  const s = makeStory();
  s.scenes[0]!.staging = "The rail runs left to right; Gabriele stands at the bow on the right.";
  const who = (facing: "left" | "right", action = "") => [{ characterId: "maria", action, expression: "", position: "left" as const, facing }];
  s.panels = [
    panel(1, 1, { sceneId: "g1-deck", characters: who("right") }),
    panel(1, 2, { sceneId: "g1-deck", characters: who("left", "walks to the stern") }),
    panel(1, 3, { sceneId: "g1-deck", characters: who("right", "turns around at a shout") }),
    panel(2, 1, { sceneId: "g2-deck" }),
    panel(2, 2, { sceneId: "g2-deck" }),
    panel(2, 3, { sceneId: "g2-deck" }),
  ];
  const { prompt } = panelPackage(s, s.panels[0]!, { withRefs: false, width: 1024, height: 1024 });
  assert.match(prompt, /STAGING .*Gabriele stands at the bow on the right\./);
  assert.match(prompt, /facing: turned toward the right edge of the frame/);
  const w = validateContinuity(s).join("\n");
  assert.match(w, /p1\.2: Maria passa dal lato destro \(p1\.1\) a quello sinistro senza girarsi/);
  assert.doesNotMatch(w, /p1\.3: Maria passa/, "si gira: nessun avviso");
  assert.match(w, /scena g2-deck: manca la mappa/);
  assert.doesNotMatch(w, /scena g1-deck: manca la mappa/);
  // senza staging la scena non entra nel prompt né nell'impronta: le immagini di prima non invecchiano
  const plain = panelPackage(s, s.panels[3]!, { withRefs: false, width: 1024, height: 1024 });
  assert.doesNotMatch(plain.prompt, /STAGING/);
  assert.deepEqual(plain.deps?.["s:g2-deck"], { time: "night", weather: "", notes: "" });
});

test("azione: segni di movimento e recitazione dinamica, stile senza divieti di testo col lettering, impronta stabile", () => {
  const s = makeStory();
  s.style = { name: "w", kind: "comic", basePrompt: "western comic art", palette: "", avoid: "anime style, text, speech bubbles, garbled text, watermark" } as Story["style"];
  const still = panel(1, 1, { sceneId: "g1-deck", characters: [{ characterId: "maria", action: "waits", expression: "eyes on the sea", position: "left" }] });
  const action = panel(1, 2, { ...still, id: "p12", index: 2, motion: "speed lines trailing her dive from left to right" });
  s.panels = [still, action];
  const opts = { withRefs: false, width: 1024, height: 1024 };
  const a = panelPackage(s, action, opts).prompt;
  assert.match(a, /MOTION MARKS: speed lines trailing her dive.*BEHIND the moving body/);
  assert.match(a, /never white, glowing/);
  assert.match(a, /ACTING: dynamic full-body action/);
  assert.doesNotMatch(a, /restrained acting/);
  const b = panelPackage(s, still, opts);
  assert.match(b.prompt, /ACTING: natural, believable, restrained/);
  assert.doesNotMatch(b.prompt, /MOTION/);
  assert.ok(!("motion" in (b.deps!.panel as object)), "senza motion l'impronta resta quella di prima");
  // il lettering del modello disegna nuvolette ed effetti sonori: niente "text" o "speech bubbles" tra le cose da evitare
  const lettered = panelPackage(s, { ...still, balloons: [{ type: "sfx", text: "BLAM!" }] }, { ...opts, lettering: "model" }).prompt;
  assert.match(lettered, /Avoid: anime style, garbled text, watermark\./);
  assert.match(lettered, /Exactly 1 lettering element in the whole panel/);
  assert.match(b.prompt, /Avoid: anime style, text, speech bubbles, garbled text, watermark\./);
});

test("nuvolette: chi parla per primo a destra e chi risponde a sinistra viene segnalato", () => {
  const s = makeStory();
  const talk = (first: "left" | "right") =>
    panel(1, 1, {
      sceneId: "g1-deck",
      characters: [
        { characterId: "maria", action: "", expression: "", position: first },
        { characterId: "gab", action: "", expression: "", position: first === "left" ? "right" : "left" },
      ],
      balloons: [
        { type: "speech", speakerId: "maria", text: "Allora?" },
        { type: "speech", speakerId: "gab", text: "Allora niente." },
      ],
    });
  s.panels = [talk("right")];
  assert.match(validateRefs(s).join("\n"), /p1\.1: parla prima Maria \(a destra\) e poi Gabriele \(a sinistra\)/);
  s.panels = [talk("left")];
  assert.doesNotMatch(validateRefs(s).join("\n"), /parla prima/);
});

test("role_brief: le guide elencate nel frontmatter arrivano in coda alle istruzioni", async () => {
  const brief = await readRoleBrief("screenwriter");
  assert.doesNotMatch(brief, /^---/);
  assert.match(brief, /# Sceneggiatore/);
  assert.match(brief, /# Guida: dialoghi credibili/);
  assert.match(brief, /# Guida: recitazione dei personaggi/);
  assert.match(brief, /# Guida: continuità/);
  assert.match(brief, /# Guida: descrivere una vignetta/);
  assert.match(brief, /# Guida: scene d'azione/);
  const editor = await readRoleBrief("dialogue-editor");
  assert.match(editor, /# Guida: dialoghi credibili/);
  assert.doesNotMatch(editor, /# Guida: continuità/);
});
