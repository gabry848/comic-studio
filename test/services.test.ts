/**
 * Test dei services del core contro una cartella dati temporanea e il motore
 * mock (gratis). Le variabili d'ambiente vanno impostate prima di importare il core.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";

const dataDir = mkdtempSync(path.join(tmpdir(), "comic-services-"));
process.env.COMIC_DATA_DIR = dataDir;
process.env.IMAGE_ENGINE = "mock";
process.env.MOCK_DELAY_MS = "5";

const core = await import("../src/core.js");

after(() => rmSync(dataDir, { recursive: true, force: true }));

const style = { name: "Ligne claire", kind: "cartoon", basePrompt: "clean line art", palette: "", avoid: "" };

async function newStory() {
  const s = await core.createStory({ request: "test" });
  await core.patchStory(s.id, { style });
  return s.id;
}

test("upsertCast riconosce un personaggio dal nome e crea id univoci", async () => {
  const id = await newStory();
  const first = await core.upsertCast(id, { characters: [{ name: "Lia", description: "Una ragazzina curiosa", visual: "girl, red coat" }] });
  assert.equal(first.characters.Lia, "lia");
  assert.equal((await core.loadStory(id)).characters[0]!.description, "Una ragazzina curiosa", "la descrizione per l'autore resta separata dal prompt");
  const again = await core.upsertCast(id, { characters: [{ name: "lia", outfit: "blue scarf" }] });
  assert.equal(again.characters.lia, "lia", "stesso nome (case-insensitive) = stesso personaggio");
  await core.upsertCast(id, { characters: [{ id: "nuovo", name: "Lia!" }] });
  const story = await core.loadStory(id);
  assert.equal(story.characters.length, 2);
  assert.equal(story.characters[0]!.outfit, "blue scarf");
  assert.equal(story.characters[1]!.id, "lia-2", "slug in collisione riceve il suffisso");
});

test("generateDesign non accoda nulla se un personaggio non ha descrizione", async () => {
  const id = await newStory();
  await core.upsertCast(id, { characters: [{ name: "Ada", visual: "old woman" }, { name: "Bo" }] });
  await assert.rejects(core.generateDesign(id), /Bo non ha una descrizione visiva/);
  assert.equal(core.listJobs(id).length, 0, "nessun job orfano");
  const story = await core.loadStory(id);
  assert.ok(story.characters.every((c) => c.sheet.status === "none"), "stato invariato");
});

test("generateDesign salva i parametri per la ripresa dopo un riavvio", async () => {
  const id = await newStory();
  await core.upsertCast(id, { characters: [{ name: "Ada", visual: "old woman" }] });
  const r = await core.generateDesign(id, { variants: 3, quality: "low" });
  assert.deepEqual(r.queued, ["personaggio Ada"]);
  const story = await core.loadStory(id);
  assert.deepEqual(story.characters[0]!.sheet.queuedWith, { engine: "mock", quality: "low", n: 3 });
  await core.waitForIdle(id, 10_000);
  const done = await core.loadStory(id);
  assert.equal(done.characters[0]!.sheet.candidates.length, 3);
});

const twoPages = [
  { panels: [{ description: "a" }, { description: "b" }] },
  { panels: [{ description: "c" }] },
];

test("updatePitch: cambia solo i campi passati, la scaletta parte vuota", async () => {
  const id = await newStory();
  const [pid] = await core.addPitches(id, [{ title: "Faro", logline: "l", premise: "p", setting: "s", twist: "t", genre: "giallo", cast: [{ name: "Elena", role: "protagonista", sketch: "curiosa" }] } as never]);
  let p = (await core.loadStory(id)).pitches[0]!;
  assert.deepEqual(p.beats, []);
  // il patch passa dallo schema come nei tool: i campi assenti non devono svuotarsi
  const patch = core.PitchPatch.parse({ beats: [{ title: "Arrivo", text: "Lei arriva al faro." }], twist: "nuovo" });
  assert.deepEqual(Object.keys(patch).sort(), ["beats", "twist"]);
  p = await core.updatePitch(id, pid!, patch);
  assert.equal(p.beats.length, 1);
  assert.equal(p.twist, "nuovo");
  assert.equal(p.premise, "p");
  assert.equal(p.genre, "giallo");
  assert.equal(p.cast.length, 1);
  await assert.rejects(core.updatePitch(id, "pitch_nope", { twist: "x" }), /non trovato/);
});

test("saveScript: replace, append e pages", async () => {
  const id = await newStory();
  await core.saveScript(id, { pages: twoPages });
  let s = await core.loadStory(id);
  assert.deepEqual(s.pages.map((p) => p.number), [1, 2]);
  assert.equal(s.panels.length, 3);

  await core.saveScript(id, { pages: [{ panels: [{ description: "d" }] }], mode: "append" });
  s = await core.loadStory(id);
  assert.deepEqual(s.pages.map((p) => p.number), [1, 2, 3]);

  await core.saveScript(id, { pages: [{ panels: [{ description: "x" }, { description: "y" }] }], mode: "pages", startPage: 2 });
  s = await core.loadStory(id);
  assert.deepEqual(s.panels.filter((p) => p.page === 2).map((p) => p.description), ["x", "y"]);
  assert.equal(s.panels.length, 5);
});

test("saveScript segnala riferimenti sconosciuti", async () => {
  const id = await newStory();
  const { warnings } = await core.saveScript(id, {
    pages: [{ panels: [{ description: "a", characters: [{ characterId: "ghost" }] }] }],
  });
  assert.ok(warnings.some((w) => w.includes("personaggio sconosciuto 'ghost'")));
});

test("reviewPanel: massimo 3 tentativi, poi decide l'utente", async () => {
  const id = await newStory();
  await core.saveScript(id, { pages: [{ panels: [{ description: "a" }] }] });
  const panelId = (await core.loadStory(id)).panels[0]!.id;

  const r1 = await core.reviewPanel(id, panelId, { ok: false, notes: "no", fix: "red coat" });
  assert.ok(r1.requeued);
  await core.waitForIdle(id, 10_000);
  const r2 = await core.reviewPanel(id, panelId, { ok: false, notes: "no" });
  assert.ok(r2.requeued);
  await core.waitForIdle(id, 10_000);
  const r3 = await core.reviewPanel(id, panelId, { ok: false, notes: "no" });
  assert.equal(r3.requeued, false);

  const p = (await core.loadStory(id)).panels[0]!;
  assert.equal(p.status, "review");
  assert.equal(p.qa?.attempt, 3);
  assert.match(p.extraPrompt, /Correction: red coat/);
  assert.equal(p.versions.length, 2, "due rigenerazioni");
});

test("queuePanels mette in coda in ordine di lettura e passa in produzione", async () => {
  const id = await newStory();
  await core.saveScript(id, { pages: twoPages });
  const r = await core.startProduction(id);
  const s = await core.loadStory(id);
  const ordered = [...s.panels].sort((a, b) => a.page - b.page || a.index - b.index).map((p) => p.id);
  assert.deepEqual(r.queued, ordered);
  assert.equal(s.phase, "production");
  await core.waitForIdle(id, 10_000);
});

test("produzione: i bozzetti in coda non contano e non si annullano con Ferma la produzione", async () => {
  const id = await newStory();
  await core.saveScript(id, { pages: twoPages });
  await core.generateThumbnails(id);
  assert.ok(core.jobSummary(id).queued + core.jobSummary(id).running > 0);
  const prod = core.jobSummary(id, core.PRODUCTION_JOBS);
  assert.equal(prod.queued + prod.running, 0);
  assert.equal(await core.cancelProduction(id), 0);
  await core.waitForIdle(id, 10_000);
  assert.equal(core.jobSummary(id).cancelled, 0);
  assert.equal(await core.storySpend(id, core.PRODUCTION_JOBS), 0);
});

test("onQueueChange riceve storyId e stato del job", async () => {
  const id = await newStory();
  await core.saveScript(id, { pages: [{ panels: [{ description: "a" }] }] });
  const events: string[] = [];
  const off = core.onQueueChange((e) => {
    if (e.storyId === id && e.status) events.push(e.status);
  });
  await core.generateThumbnails(id);
  await core.waitForIdle(id, 10_000);
  off();
  assert.deepEqual([...new Set(events)], ["queued", "running", "done"]);
});

test("resolveImage trova anche le immagini caricate dall'autore", async () => {
  const sharp = (await import("sharp")).default;
  const id = await newStory();
  await core.upsertCast(id, { characters: [{ name: "Eva", visual: "girl" }] });
  const png = await sharp({ create: { width: 16, height: 16, channels: 3, background: "#123" } }).png().toBuffer();
  const up = await core.addUpload(id, "character", "eva", png);
  const byId = await core.resolveImage(id, { characterId: "eva", imageId: up.id });
  assert.equal(byId.file, up.file);
  assert.match(byId.label, /caricata dall'autore/);
  const fallback = await core.resolveImage(id, { characterId: "eva" });
  assert.equal(fallback.file, up.file, "senza model sheet mostra l'ultima immagine caricata");
});

test("impronte: una modifica al prompt segnala cosa è da aggiornare, una nota per l'autore no", async () => {
  const id = await newStory();
  await core.upsertCast(id, {
    characters: [{ name: "Lia", description: "Una ragazzina curiosa", visual: "girl, red coat" }],
    locations: [{ name: "Porto", description: "Il porto del paese", visual: "small harbour" }],
  });
  await core.generateDesign(id, { variants: 1 });
  await core.waitForIdle(id, 10_000);
  let s = await core.loadStory(id);
  await core.approveDesign(id, "character", "lia", s.characters[0]!.sheet.candidates[0]!.id);
  await core.approveDesign(id, "location", "porto", s.locations[0]!.image.candidates[0]!.id);
  await core.saveScript(id, { pages: [{ panels: [{ description: "Lia on the pier", locationId: "porto", characters: [{ characterId: "lia" }] }] }] });
  await core.startProduction(id);
  await core.generateThumbnails(id);
  await core.waitForIdle(id, 10_000);
  s = await core.loadStory(id);
  const panelId = s.panels[0]!.id;
  assert.ok(s.panels[0]!.versions[0]!.basis?.["c:lia/ref"], "la vignetta ricorda la model sheet usata");
  assert.deepEqual(core.outdatedOf(s), { characters: {}, locations: {}, panels: {}, thumbs: {} });

  // la descrizione per l'autore non entra nei prompt
  await core.upsertCast(id, { characters: [{ id: "lia", name: "Lia", description: "Ora è più grande" }] });
  assert.deepEqual(core.outdatedOf(await core.loadStory(id)), { characters: {}, locations: {}, panels: {}, thumbs: {} });

  await core.upsertCast(id, { characters: [{ id: "lia", name: "Lia", visual: "girl, green coat" }] });
  let out = core.outdatedOf(await core.loadStory(id));
  assert.deepEqual(out.characters.lia?.reasons.map((r) => r.key), ["char"]);
  assert.deepEqual(out.panels[panelId]?.reasons.map((r) => r.text), ["Lia: nome, aspetto o vestito sono cambiati"]);
  assert.deepEqual(out.panels[panelId]?.first, ["la model sheet di Lia"]);
  assert.ok(out.thumbs[panelId], "anche la bozza");
  assert.deepEqual(out.locations, {});

  await core.patchStory(id, { style: { ...style, palette: "muted pastels" } });
  out = core.outdatedOf(await core.loadStory(id));
  assert.equal(out.locations.porto?.reasons[0]?.text, "Lo stile grafico è cambiato");
});

test("impronte: le immagini nate prima prendono lo stato di prima della modifica", async () => {
  const id = await newStory();
  await core.upsertCast(id, { characters: [{ name: "Ugo", visual: "old man" }] });
  await core.generateDesign(id, { variants: 1 });
  await core.waitForIdle(id, 10_000);
  // come una storia di prima delle impronte
  await core.updateStory(id, (s) => {
    for (const v of s.characters[0]!.sheet.candidates) delete v.basis;
  });
  assert.equal((await core.loadStory(id)).characters[0]!.sheet.candidates[0]!.basis, undefined);
  assert.deepEqual(core.outdatedOf(await core.loadStory(id)).characters, {}, "senza impronta non si sa: niente avvisi");
  await core.upsertCast(id, { characters: [{ id: "ugo", name: "Ugo", visual: "old man, beard" }] });
  assert.ok(core.outdatedOf(await core.loadStory(id)).characters.ugo, "la prima modifica dopo si vede");
});

test("da aggiornare: anteprima, va bene così e ridisegno in ordine", async () => {
  const id = await newStory();
  await core.upsertCast(id, { characters: [{ name: "Ada", visual: "girl, red coat" }, { name: "Bo", visual: "old man" }] });
  await core.generateDesign(id, { variants: 2, autoApprove: true });
  await core.waitForIdle(id, 10_000);
  await core.saveScript(id, {
    pages: [{ panels: [{ description: "Ada", characters: [{ characterId: "ada" }] }, { description: "Bo", characters: [{ characterId: "bo" }] }] }],
  });
  await core.startProduction(id);
  await core.waitForIdle(id, 10_000);
  let s = await core.loadStory(id);
  const [p1, p2] = s.panels.map((p) => p.id);

  // l'anteprima non salva: approvare l'altra versione di Ada farebbe invecchiare solo la sua vignetta
  const other = s.characters[0]!.sheet.candidates[1]!.id;
  const preview = await core.previewImpact(id, (x) => (x.characters[0]!.sheet.approvedId = other));
  assert.deepEqual(preview.items.map((e) => e.id), [p1]);
  assert.equal(preview.text, "1 vignetta");
  assert.notEqual((await core.loadStory(id)).characters[0]!.sheet.approvedId, other);

  await core.upsertCast(id, { characters: [{ id: "ada", name: "Ada", visual: "girl, green coat" }, { id: "bo", name: "Bo", visual: "old man, beard" }] });
  let sum = core.outdatedSummary(await core.loadStory(id));
  assert.equal(sum.text, "2 model sheet e 2 vignette");
  assert.equal(sum.waiting, 2, "le vignette aspettano le nuove model sheet");

  // Bo va bene così: la sua vignetta resta per la model sheet ma non aspetta più
  await core.acceptOutdated(id, [{ kind: "character", id: "bo" }]);
  sum = core.outdatedSummary(await core.loadStory(id));
  assert.deepEqual(sum.items.map((e) => `${e.kind}:${e.id}:${e.ready}`), ["character:ada:true", `panel:${p1}:false`, `panel:${p2}:true`]);

  // primo giro: la model sheet di Ada e la vignetta di Bo; quella di Ada aspetta
  let r = await core.regenerateOutdated(id);
  assert.equal(r.text, "1 model sheet e 1 vignetta");
  assert.equal(r.waiting, 1);
  await core.waitForIdle(id, 10_000);
  s = await core.loadStory(id);
  assert.equal(s.characters[0]!.sheet.candidates.length, 3, "una versione nuova, approvata subito");
  assert.equal(s.characters[0]!.sheet.approvedId, s.characters[0]!.sheet.candidates[2]!.id);
  sum = core.outdatedSummary(s);
  assert.deepEqual(sum.items.map((e) => `${e.kind}:${e.id}:${e.ready}`), [`panel:${p1}:true`]);

  r = await core.regenerateOutdated(id);
  assert.equal(r.text, "1 vignetta");
  await core.waitForIdle(id, 10_000);
  assert.equal(core.outdatedSummary(await core.loadStory(id)).items.length, 0);
});
