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
  } finally {
    process.env.COMIC_DATA_DIR = dataDir;
    rmSync(mcpDir, { recursive: true, force: true });
  }
});

test("guardaroba: vestiti con la stessa identità e vestito principale", async () => {
  const s = await core.createStory({ request: "guardaroba" });
  await core.patchStory(s.id, { style });
  await core.upsertCast(s.id, { characters: [{ name: "Ada", visual: "tall woman, short black hair", outfit: "red coat" }] });
  await core.generateDesign(s.id, { variants: 1, autoApprove: true });
  await core.waitForIdle(s.id, 10_000);
  const sheet = (await core.loadStory(s.id)).characters[0]!.sheet.approvedId!;

  const oid = await core.upsertOutfit(s.id, "ada", { name: "Divisa", description: "La divisa da guardiana", visual: "navy uniform with brass buttons" });
  assert.equal(oid, "divisa");
  assert.equal(await core.upsertOutfit(s.id, "ada", { name: "divisa", visual: "navy uniform, cap" }), "divisa", "stesso nome = stesso vestito");
  const r = await core.generateOutfitImages(s.id, "ada");
  assert.deepEqual(r.queued, ["Divisa"]);
  await core.waitForIdle(s.id, 10_000);
  let ada = (await core.loadStory(s.id)).characters[0]!;
  const outfitImg = ada.outfits[0]!.image;
  assert.equal(outfitImg.status, "approved");
  const v = outfitImg.candidates[0]!;
  assert.ok(v.refs[0]!.endsWith(`${sheet}.png`), "il vestito parte dalla model sheet approvata");
  assert.match(v.prompt, /IDENTITY: reference image 1 is the current model sheet of Ada/);
  assert.match(v.prompt, /OUTFIT: navy uniform, cap/);

  await core.setDefaultOutfit(s.id, "ada", "divisa");
  await core.waitForIdle(s.id, 10_000);
  ada = (await core.loadStory(s.id)).characters[0]!;
  assert.equal(ada.outfit, "navy uniform, cap");
  assert.equal(ada.defaultOutfitId, "divisa");
  const redrawn = ada.sheet.candidates.at(-1)!;
  assert.equal(ada.sheet.approvedId, redrawn.id, "la nuova model sheet è approvata");
  assert.ok(redrawn.refs[0]!.endsWith(`${sheet}.png`), "ridisegnata partendo dalla sheet precedente");
  assert.match(redrawn.prompt, /Change ONLY what the written notes describe differently/);

  await core.saveScript(s.id, { pages: [{ panels: [{ description: "Ada in divisa", characters: [{ characterId: "ada", outfitId: "divisa" }] }] }] });
  const st = await core.loadStory(s.id);
  const { panelPackage } = await import("../src/prompts.js");
  const pkg = panelPackage(st, st.panels[0]!, { withRefs: true, width: 1024, height: 1024 });
  assert.equal(pkg.refs[0]!.file, outfitImg.candidates[0]!.file, "la vignetta usa l'immagine del vestito");
  assert.match(pkg.prompt, /wearing "Divisa"/);

  await core.removeOutfit(s.id, "ada", "divisa");
  const after = await core.loadStory(s.id);
  assert.equal(after.characters[0]!.outfits.length, 0);
  assert.equal(after.panels[0]!.characters[0]!.outfitId, undefined, "le vignette non puntano a vestiti tolti");
});
