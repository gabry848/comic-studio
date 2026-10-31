/**
 * Bibbia del progetto: cast, ambienti e stili comuni alle storie, tenuti
 * allineati in entrambe le direzioni. Cartelle temporanee, motore mock.
 */
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import sharp from "sharp";

const dataDir = mkdtempSync(path.join(tmpdir(), "comic-bible-"));
process.env.COMIC_DATA_DIR = dataDir;
process.env.IMAGE_ENGINE = "mock";
process.env.MOCK_DELAY_MS = "5";

const core = await import("../src/core.js");

after(() => rmSync(dataDir, { recursive: true, force: true }));

const style = { name: "Acquerello", kind: "acquerello", basePrompt: "soft watercolor", palette: "", avoid: "" };
const png = () => sharp({ create: { width: 64, height: 64, channels: 3, background: "#3a6" } }).png().toBuffer();
const load = core.loadStory;

test("bibbia: il cast della prima storia serve anche alla seconda, e le modifiche girano", async () => {
  const p = await core.createProject({ name: "Saga del porto" });
  const ep1 = await core.createProjectStory(p.id, { request: "episodio 1" });
  const bibleId = (await core.loadProject(p.id)).bibleId!;
  assert.ok(bibleId);
  assert.equal((await load(bibleId)).kind, "bible");
  assert.ok(!(await core.listStories()).some((s) => s.id === bibleId), "la Bibbia non compare tra le storie");
  assert.ok(ep1.projectLinks.enabled);

  await core.upsertCast(ep1.id, {
    characters: [
      { name: "Nina", role: "protagonist", visual: "girl, red scarf" },
      { name: "Passante", role: "extra", visual: "old man" },
    ],
    locations: [{ name: "Molo", visual: "wooden pier" }],
  });
  await core.addUpload(ep1.id, "character", "nina", await png());
  await core.patchStory(ep1.id, { style });
  await core.bibleSynced();

  let bible = await load(bibleId);
  assert.deepEqual(bible.characters.map((c) => c.id), ["nina"], "sale solo il protagonista");
  assert.deepEqual(bible.locations.map((l) => l.id), ["molo"]);
  assert.equal(bible.style?.name, "Acquerello", "il primo stile diventa quello del progetto");
  const upload = bible.characters[0]!.uploads[0]!;
  const inEp1 = statSync(path.join(dataDir, "stories", ep1.id, upload.file));
  const inBible = statSync(path.join(dataDir, "stories", bibleId, upload.file));
  assert.equal(inEp1.ino, inBible.ino, "le immagini sono condivise, non copiate");
  assert.ok((await load(ep1.id)).projectLinks.localOnly.includes("c:passante"));

  const ep2 = await core.createProjectStory(p.id, { request: "episodio 2" });
  assert.deepEqual(ep2.characters.map((c) => c.id), ["nina"], "la storia nuova parte con i personaggi principali");
  assert.equal(ep2.style?.name, "Acquerello");
  assert.ok(existsSync(path.join(dataDir, "stories", ep2.id, upload.file)));

  // cambiato nella storia 2: vale per il progetto e per la storia 1
  await core.upsertCast(ep2.id, { characters: [{ id: "nina", name: "Nina", visual: "girl, blue scarf" }] });
  await core.bibleSynced();
  assert.equal((await load(bibleId)).characters[0]!.visual, "girl, blue scarf");
  assert.equal((await load(ep1.id)).characters.find((c) => c.id === "nina")!.visual, "girl, blue scarf");

  // cambiato nella Bibbia: scende in tutte e due
  await core.upsertCast(bibleId, { characters: [{ id: "nina", name: "Nina", voice: "ironica" }] });
  await core.bibleSynced();
  for (const id of [ep1.id, ep2.id]) assert.equal((await load(id)).characters.find((c) => c.id === "nina")!.voice, "ironica");

  // ambiente del progetto usato nella storia 2, poi tolto
  await core.useFromProject(ep2.id, "location", "molo", true);
  assert.ok((await load(ep2.id)).locations.some((l) => l.id === "molo"));
  await core.useFromProject(ep2.id, "location", "molo", false);
  await core.bibleSynced();
  assert.ok(!(await load(ep2.id)).locations.some((l) => l.id === "molo"));
  assert.ok((await load(bibleId)).locations.some((l) => l.id === "molo"), "il progetto lo tiene");

  // la comparsa della storia 1 portata nel progetto
  await core.promoteToProject(ep1.id, "character", "passante");
  await core.bibleSynced();
  bible = await load(bibleId);
  assert.ok(bible.characters.some((c) => c.id === "passante"));
});

test("bibbia: stile personalizzato per una storia e ritorno a quello del progetto", async () => {
  const p = await core.createProject({ name: "Serie stili" });
  const ep1 = await core.createProjectStory(p.id, { request: "uno" });
  await core.patchStory(ep1.id, { style });
  await core.bibleSynced();
  const ep2 = await core.createProjectStory(p.id, { request: "due" });
  const bibleId = (await core.loadProject(p.id)).bibleId!;

  await core.setStyleInherit(ep2.id, "style", false);
  await core.patchStory(ep2.id, { style: { ...style, name: "Flashback seppia" } });
  await core.bibleSynced();
  assert.equal((await load(bibleId)).style?.name, "Acquerello", "lo stile personalizzato non tocca il progetto");
  assert.equal((await load(ep1.id)).style?.name, "Acquerello");

  await core.setNarrativeStyle(ep1.id, { tone: "malinconico" });
  await core.bibleSynced();
  assert.equal((await load(ep2.id)).narrativeStyle?.tone, "malinconico", "lo stile narrativo ereditato arriva alla storia 2");

  await core.setStyleInherit(ep2.id, "style", true);
  assert.equal((await load(ep2.id)).style?.name, "Acquerello");
});

test("bibbia: elemento tolto dal progetto e storia nata prima della Bibbia", async () => {
  const p = await core.createProject({ name: "Vecchia serie" });
  const old = await core.createStory({ request: "storia di prima", projectId: p.id });
  await core.attachStory(p.id, old.id);
  await core.upsertCast(old.id, { characters: [{ name: "Ugo", role: "main", visual: "tall man" }], locations: [{ name: "Faro", visual: "lighthouse" }] });
  await core.patchStory(old.id, { style });
  await core.bibleSynced();
  const bibleId = await core.ensureBible(p.id);
  assert.equal((await load(bibleId)).characters.length, 0, "senza collegarla la storia vecchia non tocca il progetto");

  const r = await core.attachStoryToBible(old.id);
  assert.equal(r.characters, 1);
  const bible = await load(bibleId);
  assert.deepEqual(bible.characters.map((c) => c.id), ["ugo"]);
  assert.equal(bible.style?.name, "Acquerello");

  await assert.rejects(core.removeCastMember(bibleId, "location", "faro"), /è usato in «/, "usato da una storia: non si toglie dal progetto");
  await core.removeCastMember(old.id, "location", "faro");
  await core.bibleSynced();
  assert.ok((await load(bibleId)).locations.some((l) => l.id === "faro"), "tolto dalla storia: il progetto lo tiene");
  await core.removeCastMember(bibleId, "location", "faro");
  assert.ok(!(await load(bibleId)).locations.some((l) => l.id === "faro"), "non più usato: si toglie dal progetto");
  assert.ok((await load(old.id)).characters.some((c) => c.id === "ugo"));
});

test("bibbia: importa nel progetto personaggi e stili delle storie, senza toccare stili diversi", async () => {
  const p = await core.createProject({ name: "Due episodi vecchi" });
  const a = await core.createStory({ request: "a", projectId: p.id });
  const b = await core.createStory({ request: "b", projectId: p.id });
  for (const s of [a, b]) await core.attachStory(p.id, s.id);
  await core.upsertCast(a.id, { characters: [{ name: "Gabriele", role: "protagonist", visual: "man" }, { name: "Luca", role: "secondary", visual: "boy" }] });
  await core.upsertCast(b.id, { characters: [{ name: "Sofia", role: "protagonist", visual: "woman" }, { name: "Banditi", role: "extra", visual: "thugs" }] });
  await core.patchStory(a.id, { style });
  await core.patchStory(b.id, { style: { ...style, name: "Romance" } });

  const r = await core.importProjectBible(p.id);
  assert.equal(r.added.length, 4);
  assert.equal(r.styles.length, 1, "segnala la storia con lo stile suo");
  assert.deepEqual(r.conflicts, []);
  const bibleId = (await core.loadProject(p.id)).bibleId!;
  const bible = await load(bibleId);
  assert.deepEqual(bible.characters.map((c) => c.id).sort(), ["banditi", "gabriele", "luca", "sofia"]);
  assert.equal(bible.style?.name, "Acquerello", "lo stile della prima storia diventa quello del progetto");
  const sb = await load(b.id);
  assert.equal(sb.style?.name, "Romance", "la seconda storia tiene il suo stile");
  assert.equal(sb.projectLinks.style, false);
  assert.ok(!sb.characters.some((c) => c.id === "gabriele"), "le storie non ricevono i personaggi delle altre");
});

test("bibbia: i legami di default non sono condivisi tra storie", () => {
  const base = { request: "x", createdAt: "", updatedAt: "" };
  const a = core.Story.parse({ ...base, id: "a_000001", title: "a" });
  const b = core.Story.parse({ ...base, id: "b_000002", title: "b" });
  a.projectLinks.localOnly.push("c:x");
  assert.deepEqual(b.projectLinks.localOnly, []);
});

test("bibbia: togliere lo stile narrativo dal progetto lo toglie alle storie che lo seguono", async () => {
  const p = await core.createProject({ name: "Saga del faro" });
  const ep1 = await core.createProjectStory(p.id, { request: "episodio 1" });
  const ep2 = await core.createProjectStory(p.id, { request: "episodio 2" });
  const bibleId = (await core.loadProject(p.id)).bibleId!;
  await core.setNarrativeStyle(ep1.id, { name: "Poetico", tone: "malinconico" });
  await core.bibleSynced();
  assert.equal((await load(ep2.id)).narrativeStyle?.tone, "malinconico");

  assert.deepEqual((await core.clearNarrativeStyle(bibleId)).sort(), [bibleId, ep1.id, ep2.id].sort());
  await core.bibleSynced();
  for (const id of [bibleId, ep1.id, ep2.id]) assert.equal((await load(id)).narrativeStyle, undefined, "nessuna storia lo riporta su");
  assert.ok((await load(ep1.id)).projectLinks.narrative, "le storie continuano a seguire il progetto");

  // il prossimo stile scelto torna a valere per tutto il progetto
  await core.setNarrativeStyle(ep2.id, { name: "Noir", tone: "cupo" });
  await core.bibleSynced();
  assert.equal((await load(bibleId)).narrativeStyle?.tone, "cupo");
  assert.equal((await load(ep1.id)).narrativeStyle?.tone, "cupo");

  // da una storia sola: quella diventa personalizzata, il progetto non cambia
  await core.clearNarrativeStyle(ep1.id);
  await core.bibleSynced();
  assert.equal((await load(ep1.id)).narrativeStyle, undefined);
  assert.equal((await load(ep1.id)).projectLinks.narrative, false);
  assert.equal((await load(bibleId)).narrativeStyle?.tone, "cupo");
});
