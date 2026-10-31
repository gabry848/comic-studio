import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import type { Character, Location, ProjectLinks, Story } from "../schemas.js";
import { addLog, createStory, loadStory, onStorySaved, storyFile, updateStory } from "../store.js";
import { loadProject, updateProject } from "./projects.js";

/**
 * Bibbia del progetto: personaggi, ambienti, stile grafico e stile narrativo
 * comuni a tutte le storie. Vive in una storia nascosta (kind = "bible"), così
 * pagine, strumenti e generazioni dei personaggi funzionano uguali.
 *
 * Le storie con projectLinks.enabled usano gli elementi del progetto con lo
 * stesso id: una modifica fatta nella storia sale alla Bibbia, una fatta nella
 * Bibbia scende in tutte le storie che la usano. Le immagini si condividono
 * con hard link (stesso percorso relativo nella cartella di ogni storia).
 */

export type BibleKey = string; // "c:<id>" | "l:<id>" | "style" | "narrative"

const MAIN_ROLES: Character["role"][] = ["protagonist", "main"];

function hash(v: unknown): string {
  return v === undefined ? "" : createHash("sha1").update(JSON.stringify(v)).digest("hex").slice(0, 16);
}

function entityOf(s: Story, key: BibleKey): unknown {
  if (key === "style") return s.style ? { style: s.style, samples: s.styleSamples, ref: s.templateRefs.style } : undefined;
  if (key === "narrative") return s.narrativeStyle ? { narrativeStyle: s.narrativeStyle, image: s.narrativeImage, tests: s.styleTests, ref: s.templateRefs.narrative } : undefined;
  const id = key.slice(2);
  return key.startsWith("c:") ? s.characters.find((c) => c.id === id) : s.locations.find((l) => l.id === id);
}

function setEntity(s: Story, key: BibleKey, value: unknown): void {
  const v = structuredClone(value) as never;
  if (key === "style") {
    const b = v as { style: Story["style"]; samples: Story["styleSamples"]; ref?: Story["templateRefs"]["style"] };
    s.style = b.style;
    s.styleSamples = b.samples;
    s.templateRefs.style = b.ref;
  } else if (key === "narrative") {
    const b = v as { narrativeStyle: Story["narrativeStyle"]; image: Story["narrativeImage"]; tests: Story["styleTests"]; ref?: Story["templateRefs"]["narrative"] };
    s.narrativeStyle = b.narrativeStyle;
    s.narrativeImage = b.image;
    s.styleTests = b.tests;
    s.templateRefs.narrative = b.ref;
  } else {
    const list = (key.startsWith("c:") ? s.characters : s.locations) as (Character | Location)[];
    const i = list.findIndex((x) => x.id === key.slice(2));
    if (i >= 0) list[i] = v;
    else list.push(v);
  }
}

function removeEntity(s: Story, key: BibleKey): void {
  const id = key.slice(2);
  if (key.startsWith("c:")) s.characters = s.characters.filter((c) => c.id !== id);
  else if (key.startsWith("l:")) s.locations = s.locations.filter((l) => l.id !== id);
}

function usedInPanels(s: Story, key: BibleKey): boolean {
  const id = key.slice(2);
  return key.startsWith("c:") ? s.panels.some((p) => p.characters.some((c) => c.characterId === id)) : s.panels.some((p) => p.locationId === id);
}

function linkedKeys(l: ProjectLinks): BibleKey[] {
  return [...l.characters.map((id) => `c:${id}`), ...l.locations.map((id) => `l:${id}`), ...(l.style ? ["style"] : []), ...(l.narrative ? ["narrative"] : [])];
}

function unlink(l: ProjectLinks, key: BibleKey): void {
  const id = key.slice(2);
  if (key.startsWith("c:")) l.characters = l.characters.filter((x) => x !== id);
  else if (key.startsWith("l:")) l.locations = l.locations.filter((x) => x !== id);
  delete l.synced[key];
}

/** Tutti i file (campo `file`) citati da un elemento: versioni, vestiti, caricamenti, prove. */
function filesOf(v: unknown, out: string[] = []): string[] {
  if (Array.isArray(v)) for (const x of v) filesOf(x, out);
  else if (v && typeof v === "object") {
    for (const [k, x] of Object.entries(v)) {
      if (k === "file" && typeof x === "string") out.push(x);
      else filesOf(x, out);
    }
  }
  return out;
}

/** Porta i file dell'elemento da una storia all'altra: hard link, o copia se non si può. */
async function shareFiles(from: string, to: string, value: unknown): Promise<void> {
  for (const rel of filesOf(value)) {
    const src = storyFile(from, rel);
    const dest = storyFile(to, rel);
    if (!existsSync(src)) continue;
    if (existsSync(dest)) {
      const [a, b] = await Promise.all([fs.stat(src), fs.stat(dest)]);
      if (a.ino === b.ino && a.dev === b.dev) continue;
      await fs.rm(dest);
    }
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.link(src, dest).catch(() => fs.copyFile(src, dest));
  }
}

interface Plan {
  links: ProjectLinks;
  pushes: { key: BibleKey; value: unknown }[];
  pulls: { key: BibleKey; value: unknown }[];
  /** Tolti dalla Bibbia: la storia li perde, o li tiene come suoi se sono nelle vignette. */
  dropped: BibleKey[];
}

/** Cosa va allineato tra una storia e la Bibbia, senza toccare niente. */
function plan(s: Story, bible: Story): Plan {
  const links = structuredClone(s.projectLinks);
  links.localOnly = links.localOnly.filter((k) => entityOf(s, k) !== undefined);
  const pushes: Plan["pushes"] = [];
  const pulls: Plan["pulls"] = [];
  const dropped: BibleKey[] = [];
  const known = (key: BibleKey, list: string[]) => list.includes(key.slice(2)) || links.localOnly.includes(key);

  // elementi nuovi della storia: quelli che il progetto ha già si collegano (vince il progetto),
  // protagonisti, principali e ambienti salgono nel progetto, il resto resta della storia
  for (const c of s.characters) {
    const key = `c:${c.id}`;
    if (known(key, links.characters)) continue;
    if (entityOf(bible, key)) {
      links.characters.push(c.id);
      links.synced[key] = hash(c);
    } else if (MAIN_ROLES.includes(c.role)) links.characters.push(c.id);
    else links.localOnly.push(key);
  }
  for (const l of s.locations) {
    const key = `l:${l.id}`;
    if (known(key, links.locations)) continue;
    links.locations.push(l.id);
    if (entityOf(bible, key)) links.synced[key] = hash(l);
  }

  for (const key of linkedKeys(links)) {
    const S = entityOf(s, key);
    const B = entityOf(bible, key);
    const hs = hash(S);
    const hb = hash(B);
    const h0 = links.synced[key];
    if (key === "style" || key === "narrative") {
      // il primo stile scritto in una storia diventa quello del progetto
      if (S !== undefined && (B === undefined || (hs !== h0 && hs !== hb))) pushes.push({ key, value: S });
      else if (B !== undefined && hs !== hb) pulls.push({ key, value: B });
      else if (B !== undefined) links.synced[key] = hb;
      continue;
    }
    if (S === undefined) {
      unlink(links, key); // tolto dalla storia: il progetto lo tiene
      continue;
    }
    const localChange = hs !== h0;
    if (B === undefined) {
      if (h0 && !localChange) dropped.push(key); // tolto dal progetto
      else pushes.push({ key, value: S });
    } else if (localChange && hs !== hb) pushes.push({ key, value: S });
    else if (hs !== hb) pulls.push({ key, value: B });
    else links.synced[key] = hb;
  }
  for (const key of dropped) {
    unlink(links, key);
    if (!links.localOnly.includes(key)) links.localOnly.push(key);
  }
  return { links, pushes, pulls, dropped };
}

function applyPlan(s: Story, p: Plan): void {
  for (const { key, value } of p.pulls) {
    setEntity(s, key, value);
    p.links.synced[key] = hash(value);
  }
  for (const key of p.dropped) {
    if (!usedInPanels(s, key)) {
      removeEntity(s, key);
      p.links.localOnly = p.links.localOnly.filter((k) => k !== key);
    }
  }
  s.projectLinks = p.links;
}

function samePlanState(s: Story, p: Plan): boolean {
  return !p.pulls.length && !p.dropped.length && JSON.stringify(p.links) === JSON.stringify(s.projectLinks);
}

const syncListeners = new Set<(storyIds: string[]) => void>();

/** Avvisa quando la sincronizzazione ha cambiato delle storie (la web app aggiorna le pagine). */
export function onBibleSync(fn: (storyIds: string[]) => void): () => void {
  syncListeners.add(fn);
  return () => syncListeners.delete(fn);
}

/** Allinea Bibbia e storie del progetto: prima salgono le modifiche delle storie, poi scende la Bibbia. */
export async function syncProject(projectId: string): Promise<string[]> {
  const project = await loadProject(projectId);
  if (!project.bibleId) return [];
  let bible = await loadStory(project.bibleId).catch(() => undefined);
  if (!bible) return [];
  const stories = (await Promise.all(project.storyIds.map((id) => loadStory(id).catch(() => undefined)))).filter(
    (s): s is Story => Boolean(s && s.kind !== "bible" && s.projectLinks.enabled),
  );
  const changed: string[] = [];

  // una sola modifica per elemento: se due storie cambiano lo stesso, vince l'ultima
  const pushed = new Map<BibleKey, { key: BibleKey; value: unknown; from: string; title: string }>();
  for (const st of stories) for (const p of plan(st, bible).pushes) pushed.set(p.key, { ...p, from: st.id, title: st.title });
  if (pushed.size) {
    for (const p of pushed.values()) await shareFiles(p.from, bible.id, p.value);
    bible = (
      await updateStory(bible.id, (b) => {
        for (const p of pushed.values()) setEntity(b, p.key, p.value);
        addLog(b, "studio", `Dalle storie: ${[...pushed.values()].map((p) => `${p.key} (${p.title})`).join(", ")}`);
      })
    ).story;
    changed.push(bible.id);
  }
  const final = bible;
  /** Piano dopo la salita: chi ha perso la gara su un elemento riprende quello del progetto. */
  const planAfter = (st: Story): Plan => {
    const p = plan(st, final);
    for (const push of p.pushes) {
      const winner = pushed.get(push.key);
      if (winner && winner.from !== st.id) p.pulls.push({ key: push.key, value: entityOf(final, push.key) });
    }
    return p;
  };

  for (const st of stories) {
    const p = planAfter(st);
    if (samePlanState(st, p)) continue;
    for (const pull of p.pulls) await shareFiles(final.id, st.id, pull.value);
    await updateStory(st.id, (fresh) => {
      // rifatto sul file appena letto: una modifica arrivata nel frattempo aspetta il giro dopo
      const again = planAfter(fresh);
      again.pulls = again.pulls.filter((x) => p.pulls.some((y) => y.key === x.key));
      applyPlan(fresh, again);
    });
    changed.push(st.id);
  }
  if (changed.length) for (const fn of syncListeners) fn(changed);
  return changed;
}

const queues = new Map<string, Promise<void>>();
const waiting = new Set<string>();

/** Mette in coda una sincronizzazione del progetto (una sola in attesa per progetto). */
export function scheduleSync(projectId: string): Promise<void> {
  if (waiting.has(projectId)) return queues.get(projectId)!;
  waiting.add(projectId);
  const next = (queues.get(projectId) ?? Promise.resolve()).then(async () => {
    waiting.delete(projectId);
    try {
      await syncProject(projectId);
    } catch (e) {
      console.error(`Bibbia del progetto ${projectId}:`, e);
    }
  });
  queues.set(projectId, next);
  return next;
}

/**
 * Toglie lo stile narrativo dal progetto: dalla Bibbia e dalle storie che lo
 * seguono (quelle con uno stile loro lo tengono). Gira nella coda del progetto,
 * così nessuna sincronizzazione a metà lo riporta su dalle storie. Ritorna le
 * storie cambiate, Bibbia compresa.
 */
export function clearProjectNarrative(projectId: string, bibleId: string): Promise<string[]> {
  const job = (queues.get(projectId) ?? Promise.resolve()).then(async () => {
    const changed: string[] = [];
    for (const id of (await loadProject(projectId)).storyIds) {
      const st = await loadStory(id).catch(() => undefined);
      if (!st || st.kind === "bible" || !st.projectLinks.enabled || !st.projectLinks.narrative || !st.narrativeStyle) continue;
      await updateStory(id, (x) => {
        x.narrativeStyle = undefined;
        x.narrativeImage = { status: "none", candidates: [] };
        x.templateRefs.narrative = undefined;
        delete x.projectLinks.synced.narrative;
        addLog(x, "user", "Stile narrativo tolto dal progetto");
      });
      changed.push(id);
    }
    await updateStory(bibleId, (b) => {
      b.narrativeStyle = undefined;
      b.narrativeImage = { status: "none", candidates: [] };
      b.templateRefs.narrative = undefined;
      addLog(b, "user", "Stile narrativo tolto");
    });
    return [bibleId, ...changed];
  });
  queues.set(
    projectId,
    job.then(
      () => undefined,
      () => undefined,
    ),
  );
  return job;
}

/** Aspetta che le sincronizzazioni in corso (e quelle che fanno partire) siano finite. */
export async function bibleSynced(): Promise<void> {
  for (let i = 0; i < 20 && queues.size; i++) {
    const all = [...queues.entries()];
    await Promise.all(all.map(([, q]) => q));
    for (const [id, q] of all) if (queues.get(id) === q && !waiting.has(id)) queues.delete(id);
  }
}

/** Serve un giro di sincronizzazione dopo questo salvataggio? */
function needsSync(s: Story): boolean {
  if (s.kind === "bible") return true;
  if (!s.projectLinks.enabled) return false;
  const l = s.projectLinks;
  if (s.characters.some((c) => !l.characters.includes(c.id) && !l.localOnly.includes(`c:${c.id}`))) return true;
  if (s.locations.some((x) => !l.locations.includes(x.id) && !l.localOnly.includes(`l:${x.id}`))) return true;
  return linkedKeys(l).some((key) => hash(entityOf(s, key)) !== (l.synced[key] ?? ""));
}

onStorySaved((s) => {
  if (s.projectId && needsSync(s)) void scheduleSync(s.projectId);
});

/** Id della Bibbia del progetto, creata alla prima richiesta. */
export async function ensureBible(projectId: string): Promise<string> {
  const project = await loadProject(projectId);
  if (project.bibleId && (await loadStory(project.bibleId).catch(() => undefined))) return project.bibleId;
  const { result } = await updateProject(projectId, async (p) => {
    if (p.bibleId && (await loadStory(p.bibleId).catch(() => undefined))) return p.bibleId;
    const bible = await createStory({ title: `Bibbia ${p.name}`, request: "Bibbia del progetto: personaggi, ambienti e stili comuni a tutte le storie", projectId });
    await updateStory(bible.id, (s) => {
      s.kind = "bible";
      s.phase = "design";
    });
    p.bibleId = bible.id;
    return bible.id;
  });
  return result;
}

/**
 * Storia nuova di un progetto: usa la Bibbia, eredita gli stili e porta già
 * dentro protagonisti e personaggi principali.
 */
export async function setupProjectStory(storyId: string): Promise<Story> {
  const story = await loadStory(storyId);
  if (!story.projectId) return story;
  const bible = await loadStory(await ensureBible(story.projectId));
  const mains = bible.characters.filter((c) => MAIN_ROLES.includes(c.role));
  for (const c of mains) await shareFiles(bible.id, storyId, c);
  if (bible.style) await shareFiles(bible.id, storyId, entityOf(bible, "style"));
  const { story: updated } = await updateStory(storyId, (s) => {
    s.projectLinks = { enabled: true, characters: [], locations: [], localOnly: [], style: true, narrative: true, synced: {} };
    for (const c of mains) {
      setEntity(s, `c:${c.id}`, c);
      s.projectLinks.characters.push(c.id);
      s.projectLinks.synced[`c:${c.id}`] = hash(c);
    }
    for (const key of ["style", "narrative"]) {
      const v = entityOf(bible, key);
      if (v === undefined) continue;
      setEntity(s, key, v);
      s.projectLinks.synced[key] = hash(v);
    }
    if (mains.length) addLog(s, "studio", `Dal progetto: ${mains.map((c) => c.name).join(", ")}`);
  });
  return updated;
}

/** Storie del progetto che usano un personaggio o un ambiente della Bibbia. */
export async function storiesUsingBibleItem(bibleId: string, kind: "character" | "location", id: string): Promise<{ id: string; title: string }[]> {
  const bible = await loadStory(bibleId);
  if (bible.kind !== "bible" || !bible.projectId) return [];
  const project = await loadProject(bible.projectId);
  const key = `${kind === "character" ? "c" : "l"}:${id}`;
  const stories = (await Promise.all(project.storyIds.map((sid) => loadStory(sid).catch(() => undefined)))).filter((s): s is Story => Boolean(s));
  return stories.filter((s) => s.projectLinks.enabled && linkedKeys(s.projectLinks).includes(key)).map((s) => ({ id: s.id, title: s.title }));
}

/** Bibbia, storie che la usano e cosa usa ognuna: per le pagine del progetto. */
export async function bibleOverview(projectId: string) {
  const bibleId = await ensureBible(projectId);
  const project = await loadProject(projectId);
  const bible = await loadStory(bibleId);
  const stories = (await Promise.all(project.storyIds.map((id) => loadStory(id).catch(() => undefined)))).filter((s): s is Story => Boolean(s));
  const usedBy = (key: BibleKey) =>
    stories.filter((s) => s.projectLinks.enabled && linkedKeys(s.projectLinks).includes(key)).map((s) => ({ id: s.id, title: s.title }));
  return {
    bibleId,
    characters: bible.characters.map((c) => ({ id: c.id, name: c.name, role: c.role, usedBy: usedBy(`c:${c.id}`) })),
    locations: bible.locations.map((l) => ({ id: l.id, name: l.name, usedBy: usedBy(`l:${l.id}`) })),
    style: Boolean(bible.style),
    narrative: Boolean(bible.narrativeStyle),
    /** storie create prima della Bibbia, da collegare con "porta nel progetto" */
    unlinked: stories.filter((s) => !s.projectLinks.enabled).map((s) => ({ id: s.id, title: s.title })),
  };
}

/**
 * Accende i legami di una storia nata prima della Bibbia senza cambiarle
 * niente: tutto quello che ha resta suo, e gli stili seguono il progetto solo
 * se il progetto non ne ha uno o è lo stesso (altrimenti restano personalizzati).
 */
function enableLinks(s: Story, bible: Story): void {
  const l = s.projectLinks;
  if (l.enabled) return;
  l.enabled = true;
  for (const c of s.characters) if (!l.characters.includes(c.id)) l.localOnly.push(`c:${c.id}`);
  for (const x of s.locations) if (!l.locations.includes(x.id)) l.localOnly.push(`l:${x.id}`);
  l.localOnly = [...new Set(l.localOnly)];
  for (const key of ["style", "narrative"] as const) {
    const S = entityOf(s, key);
    const B = entityOf(bible, key);
    if (B === undefined) {
      l[key] = true; // il suo stile, se c'è, diventa quello del progetto
      delete l.synced[key];
    } else if (S === undefined || hash(S) === hash(B)) {
      l[key] = true;
      l.synced[key] = hash(S);
    } else l[key] = false;
  }
}

/**
 * Collega un elemento della storia al progetto: sale nel progetto ("up"); se il
 * progetto ha già lo stesso id con lo stesso nome, la storia usa quello del
 * progetto ("adopted"); con lo stesso id e un altro nome non si può ("conflict").
 */
function linkUp(s: Story, bible: Story, key: BibleKey): "up" | "adopted" | "conflict" | "missing" {
  const S = entityOf(s, key) as Character | Location | undefined;
  if (!S) return "missing";
  const B = entityOf(bible, key) as Character | Location | undefined;
  if (B && B.name.toLowerCase() !== S.name.toLowerCase()) return "conflict";
  const l = s.projectLinks;
  l.localOnly = l.localOnly.filter((k) => k !== key);
  const list = key.startsWith("c:") ? l.characters : l.locations;
  if (!list.includes(key.slice(2))) list.push(key.slice(2));
  // senza impronta sale nel progetto; se il progetto lo ha già, vince il progetto
  if (B) l.synced[key] = hash(S);
  else delete l.synced[key];
  return B ? "adopted" : "up";
}

async function bibleOf(storyId: string): Promise<{ story: Story; bible: Story }> {
  const story = await loadStory(storyId);
  if (story.kind === "bible") throw new Error("Questa è già la Bibbia del progetto");
  if (!story.projectId) throw new Error("La storia non fa parte di un progetto");
  const bible = await loadStory(await ensureBible(story.projectId));
  return { story, bible };
}

/**
 * Usa (on = true) o smetti di usare un elemento del progetto in questa storia.
 * Smettere di usarlo lo toglie dalla storia, se nessuna vignetta lo usa.
 */
export async function useFromProject(storyId: string, kind: "character" | "location", id: string, on: boolean): Promise<void> {
  const { bible } = await bibleOf(storyId);
  const key = `${kind === "character" ? "c" : "l"}:${id}`;
  const B = entityOf(bible, key);
  if (on && !B) throw new Error(`Nel progetto non c'è ${kind === "character" ? "il personaggio" : "l'ambiente"} ${id}`);
  if (on) await shareFiles(bible.id, storyId, B);
  await updateStory(storyId, (s) => {
    enableLinks(s, bible);
    const l = s.projectLinks;
    const list = kind === "character" ? l.characters : l.locations;
    if (on) {
      if (!list.includes(id)) list.push(id);
      l.localOnly = l.localOnly.filter((k) => k !== key);
      setEntity(s, key, B);
      l.synced[key] = hash(B);
      addLog(s, "user", `Dal progetto: ${(B as { name: string }).name}`);
    } else {
      if (usedInPanels(s, key)) throw new Error("È nelle vignette di questa storia: toglilo prima dalla sceneggiatura");
      unlink(l, key);
      removeEntity(s, key);
    }
  });
}

/** Porta nel progetto un elemento che finora era solo di questa storia. */
export async function promoteToProject(storyId: string, kind: "character" | "location", id: string): Promise<{ adopted: boolean }> {
  const { story, bible } = await bibleOf(storyId);
  const key = `${kind === "character" ? "c" : "l"}:${id}`;
  const S = entityOf(story, key) as Character | Location | undefined;
  if (!S) throw new Error(`Elemento non trovato nella storia: ${id}`);
  const B = entityOf(bible, key) as Character | Location | undefined;
  if (B && B.name.toLowerCase() !== S.name.toLowerCase()) {
    throw new Error(`Nel progetto c'è già un elemento con id ${id} (${B.name}): rinomina prima questo`);
  }
  await updateStory(storyId, (s) => {
    enableLinks(s, bible);
    linkUp(s, bible, key);
  });
  await scheduleSync(story.projectId!);
  await bibleSynced();
  return { adopted: Boolean(B) };
}

/** Tieni l'elemento solo in questa storia: non segue più il progetto. */
export async function keepInStory(storyId: string, kind: "character" | "location", id: string): Promise<void> {
  const { bible } = await bibleOf(storyId);
  const key = `${kind === "character" ? "c" : "l"}:${id}`;
  await updateStory(storyId, (s) => {
    enableLinks(s, bible);
    unlink(s.projectLinks, key);
    if (!s.projectLinks.localOnly.includes(key)) s.projectLinks.localOnly.push(key);
  });
}

/** Stile grafico o narrativo: eredita dal progetto (inherit = true) o personalizza per questa storia. */
export async function setStyleInherit(storyId: string, what: "style" | "narrative", inherit: boolean): Promise<void> {
  const { bible } = await bibleOf(storyId);
  const B = entityOf(bible, what);
  if (inherit && B) await shareFiles(bible.id, storyId, B);
  await updateStory(storyId, (s) => {
    enableLinks(s, bible);
    s.projectLinks[what] = inherit;
    if (inherit && B) {
      setEntity(s, what, B);
      s.projectLinks.synced[what] = hash(B);
    } else delete s.projectLinks.synced[what];
    addLog(s, "user", `${what === "style" ? "Stile grafico" : "Stile narrativo"}: ${inherit ? "quello del progetto" : "personalizzato per questa storia"}`);
  });
}

/**
 * Collega al progetto una storia nata prima della Bibbia: protagonisti,
 * personaggi principali e ambienti salgono nel progetto (quelli che il progetto
 * ha già, con lo stesso nome, diventano quelli del progetto). Gli stili restano
 * come sono: se sono diversi da quelli del progetto, diventano personalizzati.
 */
export async function attachStoryToBible(storyId: string): Promise<{ characters: number; locations: number }> {
  const { story, bible } = await bibleOf(storyId);
  await updateStory(storyId, (s) => {
    enableLinks(s, bible);
    for (const c of s.characters) if (MAIN_ROLES.includes(c.role)) linkUp(s, bible, `c:${c.id}`);
    for (const x of s.locations) linkUp(s, bible, `l:${x.id}`);
  });
  await scheduleSync(story.projectId!);
  await bibleSynced();
  const after = await loadStory(storyId);
  return { characters: after.projectLinks.characters.length, locations: after.projectLinks.locations.length };
}

/**
 * Porta nel progetto tutto quello che è solo nelle storie: personaggi (comparse
 * comprese) e ambienti. Gli stili della prima storia che ne ha uno diventano
 * quelli del progetto; una storia con stili diversi li tiene come personalizzati.
 */
export async function importProjectBible(projectId: string): Promise<{ added: string[]; adopted: string[]; conflicts: string[]; styles: string[] }> {
  const bibleId = await ensureBible(projectId);
  const project = await loadProject(projectId);
  const out = { added: [] as string[], adopted: [] as string[], conflicts: [] as string[], styles: [] as string[] };
  for (const sid of project.storyIds) {
    const s = await loadStory(sid).catch(() => undefined);
    if (!s || s.kind === "bible") continue;
    const l0 = s.projectLinks;
    const local = [
      ...s.characters.filter((c) => !(l0.enabled && l0.characters.includes(c.id))).map((c) => ({ key: `c:${c.id}`, name: c.name })),
      ...s.locations.filter((x) => !(l0.enabled && l0.locations.includes(x.id))).map((x) => ({ key: `l:${x.id}`, name: x.name })),
    ];
    if (!local.length && l0.enabled) continue;
    const bible = await loadStory(bibleId);
    await updateStory(sid, (st) => {
      enableLinks(st, bible);
      if (!st.projectLinks.style) out.styles.push(`${st.title}: stile grafico suo (diverso da quello del progetto)`);
      if (!st.projectLinks.narrative) out.styles.push(`${st.title}: stile narrativo suo (diverso da quello del progetto)`);
      for (const c of local) {
        const r = linkUp(st, bible, c.key);
        const label = `${c.name} (${st.title})`;
        if (r === "up") out.added.push(label);
        else if (r === "adopted") out.adopted.push(label);
        else if (r === "conflict") out.conflicts.push(label);
      }
    });
    // una storia alla volta: chi viene dopo trova nel progetto quelli già saliti
    await scheduleSync(projectId);
    await bibleSynced();
  }
  return out;
}

/** Riassunto per l'agent e per le pagine: cosa viene dal progetto in questa storia. */
export function projectLinksSummary(s: Story): { characters: string[]; locations: string[]; style: boolean; narrative: boolean } | undefined {
  if (!s.projectLinks.enabled) return undefined;
  const l = s.projectLinks;
  return { characters: l.characters, locations: l.locations, style: l.style, narrative: l.narrative };
}
