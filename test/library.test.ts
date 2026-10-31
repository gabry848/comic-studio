/**
 * Test di progetti, libreria dei template, stile narrativo, upload e importatore
 * su cartelle temporanee con il motore mock.
 */
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import sharp from "sharp";

const dataDir = mkdtempSync(path.join(tmpdir(), "comic-library-"));
process.env.COMIC_DATA_DIR = dataDir;
process.env.IMAGE_ENGINE = "mock";
process.env.MOCK_DELAY_MS = "5";

const core = await import("../src/core.js");

after(() => rmSync(dataDir, { recursive: true, force: true }));

const style = { name: "Acquerello", kind: "acquerello", basePrompt: "soft watercolor", palette: "", avoid: "" };
const png = () => sharp({ create: { width: 64, height: 64, channels: 3, background: "#c33" } }).png().toBuffer();

test("progetti: storie nel progetto e spostamento tra progetti", async () => {
  const a = await core.createProject({ name: "Saga del faro", brief: "una serie" });
  const b = await core.createProject({ name: "Altro" });
  const s1 = await core.createProjectStory(a.id, { request: "episodio 1" });
  const s2 = await core.createProjectStory(a.id, { request: "episodio 2" });
  assert.deepEqual((await core.projectStories(a.id)).map((s) => s.id), [s1.id, s2.id]);
  await core.attachStory(b.id, s2.id);
  assert.deepEqual((await core.projectStories(a.id)).map((s) => s.id), [s1.id]);
  assert.deepEqual((await core.loadProject(a.id)).storyIds, [s1.id]);
  assert.equal((await core.loadStory(s2.id)).projectId, b.id);
  const list = await core.listProjects();
  assert.equal(list.find((p) => p.id === a.id)?.stories, 1);
});

test("upload: riferimento per la model sheet e approvazione diretta", async () => {
  const s = await core.createStory({ request: "x" });
  await core.patchStory(s.id, { style });
  await core.upsertCast(s.id, { characters: [{ name: "Nora", visual: "tall woman" }] });
  const up = await core.addUpload(s.id, "character", "nora", await png());
  assert.equal(up.engine, "upload");
  await core.generateDesign(s.id, { characterIds: ["nora"], variants: 1 });
  await core.waitForIdle(s.id, 10_000);
  let story = await core.loadStory(s.id);
  const cand = story.characters[0]!.sheet.candidates[0]!;
  assert.deepEqual(cand.refs, [up.file], "la proposta usa l'immagine caricata come riferimento");
  assert.match(cand.prompt, /IDENTITY: Nora is the person shown in reference image 1/);
  assert.match(cand.prompt, /WRITTEN NOTES \(secondary to the references\): tall woman/);
  await core.useUploadAsSheet(s.id, "character", "nora", up.id);
  story = await core.loadStory(s.id);
  assert.equal(story.characters[0]!.sheet.approvedId, up.id);
});

test("libreria: pubblica, usa in un'altra storia, nuova versione e aggiornamento", async () => {
  const src = await core.createStory({ request: "fonte" });
  await core.patchStory(src.id, { style });
  await core.upsertCast(src.id, { characters: [{ name: "Ugo", description: "Un ometto allegro col cappello verde", visual: "short man, green hat" }] });
  await core.generateDesign(src.id, { variants: 1 });
  await core.waitForIdle(src.id, 10_000);

  const t1 = await core.publishToLibrary(src.id, "character", "ugo");
  assert.equal(t1.version, 1);
  assert.equal(t1.images.filter((i) => i.role === "sheet").length, 1);
  assert.ok(existsSync(core.templateFile(t1.id, t1.images[0]!.file)));
  assert.deepEqual((await core.loadStory(src.id)).characters[0]!.templateRef, { id: t1.id, version: 1 });

  const dst = await core.createStory({ request: "destinazione" });
  await core.upsertCast(dst.id, { characters: [{ name: "Ugo", visual: "other" }] });
  const used = await core.useTemplate(dst.id, t1.id);
  assert.equal(used.id, "ugo-2", "id univoco nella storia di destinazione");
  let d = await core.loadStory(dst.id);
  const copy = d.characters.find((c) => c.id === "ugo-2")!;
  assert.equal(copy.visual, "short man, green hat");
  assert.equal(copy.description, "Un ometto allegro col cappello verde");
  assert.equal(copy.sheet.status, "approved");
  assert.ok(existsSync(core.storyFile(dst.id, copy.sheet.candidates[0]!.file)));

  await core.upsertCast(src.id, { characters: [{ id: "ugo", name: "Ugo", visual: "short man, red hat" }] });
  const t2 = await core.publishToLibrary(src.id, "character", "ugo");
  assert.equal(t2.id, t1.id);
  assert.equal(t2.version, 2);

  const r = await core.updateFromTemplate(dst.id, "character", "ugo-2");
  assert.deepEqual(r, { from: 1, to: 2 });
  d = await core.loadStory(dst.id);
  assert.equal(d.characters.find((c) => c.id === "ugo-2")!.visual, "short man, red hat");
  assert.equal((await core.listLibrary("character")).length, 1);
});

test("libreria: il personaggio si pubblica e si usa intero (versioni, guardaroba)", async () => {
  const src = await core.createStory({ request: "fonte completa" });
  await core.patchStory(src.id, { style });
  await core.upsertCast(src.id, { characters: [{ name: "Lia", visual: "young woman, red scarf" }] });
  await core.generateDesign(src.id, { variants: 1, autoApprove: true });
  await core.waitForIdle(src.id, 10_000);
  await core.generateDesign(src.id, { characterIds: ["lia"], variants: 1, autoApprove: true, keepIdentity: true } as never);
  await core.waitForIdle(src.id, 10_000);
  await core.upsertOutfit(src.id, "lia", { name: "Cappotto", visual: "long grey coat" });
  await core.waitForIdle(src.id, 10_000);
  await core.setDefaultOutfit(src.id, "lia", "cappotto");
  await core.addUpload(src.id, "character", "lia", await png());
  const lia = (await core.loadStory(src.id)).characters[0]!;
  assert.equal(lia.sheet.candidates.length, 2);

  const t = await core.publishToLibrary(src.id, "character", "lia");
  const count = (role: string) => t.images.filter((i) => i.role === role).length;
  assert.equal(count("sheet"), 2, "tutte le versioni");
  assert.equal(count("outfit"), lia.outfits.reduce((a, o) => a + o.image.candidates.length, 0));
  assert.equal(count("upload"), 1);
  assert.equal(t.images[0]!.id, lia.sheet.approvedId, "la versione in uso è la copertina");
  for (const img of t.images) assert.ok(existsSync(core.templateFile(t.id, img.file)), img.file);

  const dst = await core.createStory({ request: "destinazione completa" });
  const used = await core.useTemplate(dst.id, t.id);
  const copy = (await core.loadStory(dst.id)).characters.find((c) => c.id === used.id)!;
  assert.deepEqual(copy.sheet.candidates.map((v) => v.id), lia.sheet.candidates.map((v) => v.id));
  assert.equal(copy.sheet.approvedId, lia.sheet.approvedId);
  assert.deepEqual(copy.outfits.map((o) => o.id), lia.outfits.map((o) => o.id));
  assert.deepEqual(copy.mainOutfits, lia.mainOutfits);
  assert.equal(copy.uploads.length, 1);
  assert.deepEqual(copy.templateRef, { id: t.id, version: 1 });
  const files = [...copy.sheet.candidates, ...copy.uploads, ...copy.outfits.flatMap((o) => o.image.candidates)].map((v) => v.file);
  for (const f of files) {
    assert.ok(f.startsWith(`characters/${used.id}/`), f);
    assert.ok(existsSync(core.storyFile(dst.id, f)), f);
  }

  // aggiornare dal template rimette tutto, anche il guardaroba tolto nella storia
  await core.upsertOutfit(src.id, "lia", { name: "Impermeabile", visual: "yellow raincoat" });
  await core.waitForIdle(src.id, 10_000);
  const t2 = await core.publishToLibrary(src.id, "character", "lia");
  await core.useTemplate(dst.id, t2.id);
  const r = await core.updateFromTemplate(dst.id, "character", used.id!);
  assert.deepEqual(r, { from: 1, to: 2 });
  const updated = (await core.loadStory(dst.id)).characters.find((c) => c.id === used.id)!;
  assert.ok(updated.outfits.some((o) => o.id === "impermeabile"));
  assert.equal(updated.name, "Lia");
});

test("stile narrativo e stile grafico come template", async () => {
  const s = await core.createStory({ request: "x" });
  await core.patchStory(s.id, { style });
  await core.setNarrativeStyle(s.id, { voice: "prima persona, didascalie brevi", rules: ["niente parolacce"] });
  const t = await core.addStyleTest(s.id, { prompt: "scena al porto", output: "Il mare taceva." });
  await core.updateStyleTest(s.id, t.id, { analysis: "coerente" });
  let story = await core.loadStory(s.id);
  assert.equal(story.styleTests[0]!.analysis, "coerente");
  assert.match(core.narrativeStyleBlock(story), /Voce: prima persona/);

  await core.generateStyleSamples(s.id, { subject: "a lighthouse" });
  await core.waitForIdle(s.id, 10_000);
  story = await core.loadStory(s.id);
  assert.equal(story.styleSamples.candidates.length, 1);

  const ts = await core.publishToLibrary(s.id, "style");
  const tn = await core.publishToLibrary(s.id, "narrative");
  const other = await core.createStory({ request: "y" });
  await core.useTemplate(other.id, ts.id);
  await core.useTemplate(other.id, tn.id);
  const o = await core.loadStory(other.id);
  assert.equal(o.style?.basePrompt, "soft watercolor");
  assert.deepEqual(o.narrativeStyle?.rules, ["niente parolacce"]);
  assert.equal(o.styleSamples.approvedId, o.styleSamples.candidates[0]!.id);
});

test("importatore: copia le storie MCP senza toccare l'originale", async () => {
  const mcpDir = mkdtempSync(path.join(tmpdir(), "comic-mcp-"));
  try {
    // una storia "MCP" creata in un'altra cartella dati
    process.env.COMIC_DATA_DIR = mcpDir;
    const orig = await core.createStory({ request: "storia MCP" });
    process.env.COMIC_DATA_DIR = dataDir;
    const sourceDir = path.join(mcpDir, "stories");
    const list = await core.listImportable(sourceDir);
    assert.equal(list.length, 1);
    assert.equal(list[0]!.alreadyImported, false);
    const p = await core.createProject({ name: "Importate" });
    const r = await core.importStories([orig.id], p.id, sourceDir);
    assert.deepEqual(r.imported, [orig.id]);
    assert.equal((await core.loadStory(orig.id)).projectId, p.id);
    assert.ok(existsSync(path.join(sourceDir, orig.id, "bible.json")), "l'originale resta");
    const again = await core.importStories([orig.id], p.id, sourceDir);
    assert.deepEqual(again.skipped, [orig.id]);

    // senza progetto: ogni storia diventa un progetto nuovo con il suo titolo
    process.env.COMIC_DATA_DIR = mcpDir;
    const other = await core.createStory({ request: "un cowboy sull'oceano", title: "Polvere e Oceano" });
    process.env.COMIC_DATA_DIR = dataDir;
    const before = (await core.listProjects()).length;
    const fresh = await core.importStories([other.id], undefined, sourceDir);
    assert.deepEqual(fresh.imported, [other.id]);
    const np = await core.loadProject(fresh.projects[other.id]!);
    assert.equal(np.name, "Polvere e Oceano");
    assert.equal(np.brief, "un cowboy sull'oceano");
    assert.deepEqual(np.storyIds, [other.id]);
    assert.equal((await core.loadStory(other.id)).projectId, np.id);
    assert.equal((await core.listProjects()).length, before + 1);
    assert.deepEqual((await core.loadProject(p.id)).storyIds, [orig.id], "il progetto esistente non cambia");
  } finally {
    process.env.COMIC_DATA_DIR = dataDir;
    rmSync(mcpDir, { recursive: true, force: true });
  }
});

const outfit = (c: { outfits: { id: string }[] }, id: string) => c.outfits.find((o) => o.id === id) as Awaited<ReturnType<typeof core.loadStory>>["characters"][number]["outfits"][number];

test("guardaroba: vestito di base disegnato, vestito principale senza nuove versioni", async () => {
  const s = await core.createStory({ request: "guardaroba" });
  await core.patchStory(s.id, { style });
  await core.upsertCast(s.id, { characters: [{ name: "Ada", visual: "tall woman, short black hair", outfit: "red coat" }] });
  await core.generateDesign(s.id, { variants: 1, autoApprove: true });
  await core.waitForIdle(s.id, 10_000);
  let ada = (await core.loadStory(s.id)).characters[0]!;
  const sheet = ada.sheet.approvedId!;

  // il vestito con cui nasce la versione è nel guardaroba, disegnato come gli altri vestiti, ed è il principale
  const base = core.baseOutfitOf(ada, sheet)!;
  assert.equal(base.visual, "red coat");
  assert.equal(core.mainOutfitFor(ada, sheet)?.id, base.id);
  const baseImg = core.outfitImageFor(base, sheet)!;
  assert.notEqual(baseImg.file, ada.sheet.candidates[0]!.file, "non è la model sheet");
  assert.ok(baseImg.refs[0]!.endsWith(`${sheet}.png`));
  assert.match(baseImg.prompt, /OUTFIT: exactly the clothes worn in reference image 1/);

  const oid = await core.upsertOutfit(s.id, "ada", { name: "Divisa", description: "La divisa da guardiana", visual: "navy uniform with brass buttons" });
  assert.equal(oid, "divisa");
  assert.equal(await core.upsertOutfit(s.id, "ada", { name: "divisa", visual: "navy uniform, cap" }), "divisa", "stesso nome = stesso vestito");
  const r = await core.generateOutfitImages(s.id, "ada");
  assert.deepEqual(r.queued, ["Divisa"], "il vestito di base ha già la sua immagine");
  await core.waitForIdle(s.id, 10_000);
  ada = (await core.loadStory(s.id)).characters[0]!;
  const v = outfit(ada, "divisa").image.candidates[0]!;
  assert.ok(v.refs[0]!.endsWith(`${sheet}.png`), "il vestito parte dalla model sheet approvata");
  assert.match(v.prompt, /IDENTITY: reference image 1 is the current model sheet of Ada/);
  assert.match(v.prompt, /OUTFIT: navy uniform, cap/);

  // rendere principale un vestito non ridisegna il personaggio e non crea versioni
  const made = await core.setDefaultOutfit(s.id, "ada", "divisa");
  assert.equal(made.drawing, false);
  await core.waitForIdle(s.id, 10_000);
  ada = (await core.loadStory(s.id)).characters[0]!;
  assert.equal(ada.sheet.candidates.length, 1, "stessa versione");
  assert.equal(ada.outfit, "red coat", "il vestito della model sheet non cambia");
  assert.equal(core.mainOutfitFor(ada, sheet)?.id, "divisa");
  assert.equal(outfit(ada, "divisa").image.candidates.length, 1, "nessun ridisegno");

  // nelle vignette senza vestito indicato indossa il principale
  await core.saveScript(s.id, {
    pages: [{ panels: [{ description: "Ada in divisa", characters: [{ characterId: "ada", outfitId: "divisa" }] }, { description: "Ada di nuovo", characters: [{ characterId: "ada" }] }] }],
  });
  const st = await core.loadStory(s.id);
  const { panelPackage } = await import("../src/prompts.js");
  for (const panel of st.panels) {
    const pkg = panelPackage(st, panel, { withRefs: true, width: 1024, height: 1024 });
    assert.equal(pkg.refs[0]!.file, v.file, "la vignetta usa l'immagine del vestito");
    assert.match(pkg.prompt, /wearing "Divisa"/);
  }

  await core.removeOutfit(s.id, "ada", "divisa");
  const after = await core.loadStory(s.id);
  assert.equal(outfit(after.characters[0]!, "divisa"), undefined);
  assert.equal(after.panels[0]!.characters[0]!.outfitId, undefined, "le vignette non puntano a vestiti tolti");
  assert.equal(core.mainOutfitFor(after.characters[0]!, sheet)?.id, base.id, "torna principale il vestito di base");
});

test("guardaroba per versione: ogni versione ha il suo vestito di base", async () => {
  const s = await core.createStory({ request: "versioni" });
  await core.patchStory(s.id, { style });
  await core.upsertCast(s.id, { characters: [{ name: "Ivo", visual: "blond boy", outfit: "jeans and t-shirt" }] });
  await core.generateDesign(s.id, { variants: 1, autoApprove: true });
  await core.waitForIdle(s.id, 10_000);
  const v1 = (await core.loadStory(s.id)).characters[0]!.sheet.approvedId!;

  await core.upsertOutfit(s.id, "ivo", { name: "Felpa", visual: "grey hoodie" });
  await core.upsertOutfit(s.id, "ivo", { name: "Smoking", visual: "black tuxedo", scope: "version" });
  await core.generateOutfitImages(s.id, "ivo");
  await core.waitForIdle(s.id, 10_000);
  let ivo = (await core.loadStory(s.id)).characters[0]!;
  assert.deepEqual(outfit(ivo, "smoking").sheetIds, [v1], "il vestito di una sola versione ricorda quale");

  // nuova versione (capelli e vestito diversi): nuovo vestito di base, la felpa si ridisegna, lo smoking no
  await core.upsertCast(s.id, { characters: [{ id: "ivo", name: "Ivo", visual: "boy with dark hair", outfit: "school uniform" }] });
  await core.generateDesign(s.id, { characterIds: ["ivo"], variants: 1, autoApprove: true });
  await core.waitForIdle(s.id, 10_000);
  ivo = (await core.loadStory(s.id)).characters[0]!;
  const v2 = ivo.sheet.approvedId!;
  assert.notEqual(v2, v1);
  const base1 = core.baseOutfitOf(ivo, v1)!;
  const base2 = core.baseOutfitOf(ivo, v2)!;
  assert.notEqual(base1.id, base2.id, "un vestito di base per versione");
  assert.equal(base1.visual, "jeans and t-shirt");
  assert.equal(base2.visual, "school uniform");
  assert.deepEqual(base1.image.candidates.map((x) => x.basedOn), [v1], "le immagini delle due versioni restano separate");
  assert.deepEqual(base2.image.candidates.map((x) => x.basedOn), [v2]);
  assert.ok(core.outfitImageFor(outfit(ivo, "felpa"), v2), "felpa ridisegnata per la v2");
  assert.equal(outfit(ivo, "smoking").image.candidates.length, 1, "lo smoking non si ridisegna");

  // tornare alla v1 non ridisegna niente
  await core.approveDesign(s.id, "character", "ivo", v1);
  await core.waitForIdle(s.id, 10_000);
  ivo = (await core.loadStory(s.id)).characters[0]!;
  assert.equal(outfit(ivo, "felpa").image.candidates.length, 2);
  assert.equal(core.mainOutfitFor(ivo, v1)?.id, base1.id);

  // lo smoking (solo v1) reso principale anche sulla v2: si aggiunge la v2 e si disegna per lei, senza nuove versioni
  await core.approveDesign(s.id, "character", "ivo", v2);
  const made = await core.setDefaultOutfit(s.id, "ivo", "smoking");
  assert.equal(made.drawing, true);
  await core.waitForIdle(s.id, 10_000);
  ivo = (await core.loadStory(s.id)).characters[0]!;
  assert.equal(ivo.sheet.candidates.length, 2);
  const smoking = outfit(ivo, "smoking");
  assert.deepEqual(smoking.sheetIds, [v1, v2]);
  assert.ok(core.outfitImageFor(smoking, v2));
  assert.equal(core.mainOutfitFor(ivo, v2)?.id, "smoking");
  assert.equal(core.mainOutfitFor(ivo, v1)?.id, base1.id, "il principale è per versione");
  await assert.rejects(core.setDefaultOutfit(s.id, "ivo", base1.id), /un'altra versione/);

  await core.upsertOutfit(s.id, "ivo", { id: "smoking", name: "Smoking", scope: "all" });
  ivo = (await core.loadStory(s.id)).characters[0]!;
  assert.equal(outfit(ivo, "smoking").scope, "all");
  assert.deepEqual(outfit(ivo, "smoking").sheetIds, []);
});

test("guardaroba: migrazione dal modello con un solo vestito di base", async () => {
  const s = await core.createStory({ request: "vecchia" });
  await core.patchStory(s.id, { style });
  await core.upsertCast(s.id, { characters: [{ name: "Lea", visual: "girl", outfit: "green dress" }] });
  await core.generateDesign(s.id, { variants: 2 });
  await core.waitForIdle(s.id, 10_000);
  // com'era prima: un vestito di base con le model sheet come immagini (più un disegno vero) e il principale unico
  const st = await core.loadStory(s.id);
  const lea = st.characters[0]!;
  const [a, b] = lea.sheet.candidates;
  const drawn = { ...a!, id: "img_drawn", file: "characters/lea/outfits/x.png", basedOn: a!.id };
  lea.outfits = [
    {
      id: "vestito-di-base",
      name: "Vestito di base",
      description: "Il vestito verde",
      visual: "green dress",
      image: { status: "approved", candidates: [{ ...a!, basedOn: a!.id }, { ...b!, basedOn: b!.id }, drawn] },
      scope: "all",
      sheetIds: [],
    },
  ];
  lea.defaultOutfitId = "vestito-di-base";
  assert.equal(core.migrateWardrobe(lea), true);
  assert.equal(lea.defaultOutfitId, undefined);
  assert.ok(!lea.outfits.some((o) => o.id === "vestito-di-base"));
  const baseA = core.baseOutfitOf(lea, a!.id)!;
  const baseB = core.baseOutfitOf(lea, b!.id)!;
  assert.deepEqual(baseA.image.candidates.map((x) => x.id), ["img_drawn"], "il disegno vero passa al vestito di base della sua versione");
  assert.equal(baseB.image.candidates.length, 0, "le model sheet escono dal guardaroba: questo va disegnato");
  assert.equal(baseB.description, "Il vestito verde");
  assert.equal(core.migrateWardrobe(lea), false, "una volta sola");

  // un "Vestito di base" rifatto a mano come vestito normale si unisce a quello della sua versione
  lea.outfits.push({ id: "vestito-di-base", name: "Vestito di base", description: "", visual: "long green dress", image: { status: "approved", candidates: [{ ...drawn, id: "img_hand", basedOn: b!.id }] }, scope: "all", sheetIds: [] });
  assert.equal(core.migrateWardrobe(lea), true);
  assert.ok(!lea.outfits.some((o) => o.id === "vestito-di-base"));
  assert.deepEqual(core.baseOutfitOf(lea, b!.id)!.image.candidates.map((x) => x.id), ["img_hand"]);
  assert.equal(core.baseOutfitOf(lea, b!.id)!.visual, "long green dress");
});
