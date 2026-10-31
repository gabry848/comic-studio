/**
 * Test del cestino: storie e progetti spostati in trash/ e ripristinati com'erano.
 */
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";

const dataDir = mkdtempSync(path.join(tmpdir(), "comic-trash-"));
process.env.COMIC_DATA_DIR = dataDir;
after(() => rmSync(dataDir, { recursive: true, force: true }));

const core = await import("../src/core.js");

test("storia nel cestino: sparisce da progetto ed elenco, torna al suo posto", async () => {
  const p = await core.createProject({ name: "Prova" });
  const a = await core.createProjectStory(p.id, { request: "a", title: "Prima" });
  const b = await core.createProjectStory(p.id, { request: "b", title: "Seconda" });
  const c = await core.createProjectStory(p.id, { request: "c", title: "Terza" });

  const entry = await core.trashStory(b.id);
  assert.equal(entry.kind, "story");
  assert.equal(entry.position, 1);
  assert.ok(!existsSync(core.storyDir(b.id)));
  assert.deepEqual((await core.loadProject(p.id)).storyIds, [a.id, c.id]);
  assert.ok(!(await core.listStories()).some((s) => s.id === b.id));
  assert.equal((await core.listTrash())[0]?.id, entry.id);

  await core.restoreTrash(entry.id);
  assert.equal((await core.loadStory(b.id)).title, "Seconda");
  assert.deepEqual((await core.loadProject(p.id)).storyIds, [a.id, b.id, c.id]);
  assert.equal((await core.listTrash()).length, 0);
});

test("progetto nel cestino con le sue storie; la storia non si ripristina senza il suo progetto", async () => {
  const p = await core.createProject({ name: "Da buttare" });
  const s1 = await core.createProjectStory(p.id, { request: "x", title: "Uno" });
  const s2 = await core.createProjectStory(p.id, { request: "y", title: "Due" });
  const single = await core.trashStory(s1.id);

  const entry = await core.trashProject(p.id);
  assert.deepEqual(entry.storyIds, [s2.id]);
  assert.ok(!existsSync(core.projectFile(p.id)));
  assert.ok(!(await core.listProjects()).some((x) => x.id === p.id));
  await assert.rejects(core.restoreTrash(single.id), /ripristina prima il progetto/);

  await core.restoreTrash(entry.id);
  assert.equal((await core.loadProject(p.id)).name, "Da buttare");
  assert.equal((await core.loadStory(s2.id)).title, "Due");
  await core.restoreTrash(single.id);
  assert.deepEqual((await core.loadProject(p.id)).storyIds, [s1.id, s2.id]);
});
