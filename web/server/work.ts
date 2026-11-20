import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { publish } from "./bus.js";
import { getConfig, loadProject, loadStory, newId, writeAtomic } from "./core.js";
import { STORY_SECTIONS, type StorySection, type WriteTarget } from "./agent/writes.js";

/**
 * Sessioni di lavoro: chi sta modificando quale parte di un progetto. Un agent
 * esterno (Claude Desktop, claude.ai, Claude Code) apre una sessione con
 * work_start, la allarga scrivendo, la chiude con work_done; dopo IDLE_MS senza
 * chiamate scade, e l'utente può revocarla dalla web app. L'agent della web app
 * prende gli ambiti durante una sua risposta e li lascia alla fine. Le modifiche
 * fatte a mano non prendono niente, ma si fermano sugli ambiti occupati.
 *
 * Un ambito è un percorso: "p:<progetto>", "p:<progetto>/info",
 * "p:<progetto>/bible/characters", "p:<progetto>/s:<storia>/plot",
 * "s:<storia>/plot" (storia senza progetto), "shared/library". Due ambiti sono in
 * conflitto se uno contiene l'altro. In una storia collegata alla Bibbia del
 * progetto personaggi, ambienti, oggetti e stili salgono alla Bibbia e scendono
 * in tutte le storie collegate: lì l'ambito comprende anche quello della Bibbia.
 */

export const IDLE_MS = 15 * 60_000;
const HISTORY = 20;

const BIBLE_SECTIONS = ["characters", "locations", "props", "style", "narrative"] as const;

export const SECTION_LABEL: Record<StorySection | "all" | "info" | "bible", string> = {
  characters: "Personaggi",
  locations: "Ambienti",
  props: "Oggetti",
  style: "Stile grafico",
  narrative: "Stile narrativo",
  plot: "Trama",
  storyboard: "Storyboard",
  production: "Produzione",
  reader: "Lettura ed export",
  all: "tutto",
  info: "nome, idea e copertina",
  bible: "Bibbia",
};

export interface Lease {
  /** work_… per i client esterni, chat:<id> per l'agent della web app */
  id: string;
  kind: "external" | "chat";
  /** chi lavora: «Claude Desktop», «Agent della web app»… */
  agent: string;
  /** cosa sta facendo, in breve */
  intent: string;
  projectId?: string;
  storyId?: string;
  /** ambiti presi: etichetta in italiano e percorsi */
  scopes: { label: string; paths: string[] }[];
  /** le sole etichette, per l'interfaccia */
  labels: string[];
  startedAt: string;
  lastSeen: string;
  status: "active" | "done" | "revoked" | "expired";
  endedAt?: string;
  summary?: string;
}

export type WorkAction = "started" | "extended" | "done" | "revoked" | "expired";

/** Una scrittura ferma su un ambito che sta usando qualcun altro. */
export class WorkConflict extends Error {
  constructor(
    readonly lease: Lease,
    /** cosa si voleva toccare */
    readonly label: string,
    /** cosa, di quello, tiene l'altra sessione */
    readonly held: string[],
  ) {
    const what = held.length === 1 && held[0] === label ? label : `${label} (${held.join(", ")})`;
    super(`${what}: in modifica da ${lease.agent} («${lease.intent}») da ${minutes(lease.startedAt)}.`);
  }
}

let clock = () => Date.now();
/** Per i test: sostituisce l'orologio. */
export function setClock(fn: () => number): void {
  clock = fn;
}
const nowIso = () => new Date(clock()).toISOString();

function minutes(since: string): string {
  const m = Math.max(0, Math.round((clock() - Date.parse(since)) / 60_000));
  return m < 1 ? "meno di un minuto" : m === 1 ? "1 minuto" : `${m} minuti`;
}

const contains = (outer: string, inner: string) => inner === outer || inner.startsWith(`${outer}/`);
const overlaps = (a: string, b: string) => contains(a, b) || contains(b, a);

// --- archivio: le sessioni esterne si salvano, quelle della chat durano una risposta

const leases = new Map<string, Lease>();
let loadedFrom: string | undefined;
const file = () => path.join(getConfig().dataDir, "work-sessions.json");

function load(): void {
  if (loadedFrom === file()) return;
  leases.clear();
  loadedFrom = file();
  if (!existsSync(file())) return;
  try {
    for (const l of (JSON.parse(readFileSync(file(), "utf8")) as { leases: Lease[] }).leases) leases.set(l.id, l);
  } catch {
    // file rovinato: si riparte senza sessioni
  }
}

let saving = Promise.resolve();
function save(): Promise<void> {
  const external = [...leases.values()].filter((l) => l.kind === "external");
  const active = external.filter((l) => l.status === "active");
  const ended = external.filter((l) => l.status !== "active").sort((a, b) => (b.endedAt ?? "").localeCompare(a.endedAt ?? "")).slice(0, HISTORY);
  for (const l of external) if (l.status !== "active" && !ended.includes(l)) leases.delete(l.id);
  const data = JSON.stringify({ leases: [...active, ...ended] }, null, 2);
  saving = saving.then(() => writeAtomic(file(), data)).catch((e) => console.error("[work] salvataggio fallito", e));
  return saving;
}

function emit(action: WorkAction, lease: Lease): void {
  publish({ type: "work", action, lease });
}

function end(lease: Lease, status: Lease["status"], summary?: string): void {
  lease.status = status;
  lease.endedAt = nowIso();
  if (summary) lease.summary = summary;
  if (lease.kind === "chat") leases.delete(lease.id);
  emit(status as WorkAction, lease);
}

/** Chiude le sessioni esterne ferme da più di IDLE_MS. */
export function sweep(): void {
  load();
  let changed = false;
  for (const l of leases.values()) {
    if (l.kind !== "external" || l.status !== "active" || clock() - Date.parse(l.lastSeen) <= IDLE_MS) continue;
    end(l, "expired");
    changed = true;
  }
  if (changed) void save();
}

let sweeper: ReturnType<typeof setInterval> | undefined;
/** Controllo periodico delle scadenze (lo avvia lo studio). */
export function startSweeper(): void {
  sweeper ??= setInterval(sweep, 30_000);
  sweeper.unref();
}

export function activeLeases(): Lease[] {
  sweep();
  return [...leases.values()].filter((l) => l.status === "active");
}

export function getLease(id: string): Lease | undefined {
  sweep();
  return leases.get(id);
}

// --- dagli obiettivi di scrittura agli ambiti

interface Resolved {
  paths: string[];
  label: string;
}

async function storyInfo(storyId: string) {
  try {
    const s = await loadStory(storyId);
    return { kind: s.kind, title: s.title, projectId: s.projectId, links: s.projectLinks };
  } catch {
    // storia inesistente: il tool fallirà da solo, qui basta un ambito che non tocca nessuno
    return undefined;
  }
}

async function projectName(projectId: string): Promise<string> {
  return loadProject(projectId)
    .then((p) => `progetto «${p.name}»`)
    .catch(() => `progetto ${projectId}`);
}

async function resolve(t: WriteTarget): Promise<Resolved> {
  if ("shared" in t) return { paths: [`shared/${t.shared}`], label: t.shared === "library" ? "Libreria comune" : "Cestino" };
  if ("projectId" in t) {
    const base = `p:${t.projectId}`;
    const where = await projectName(t.projectId);
    if (t.section === "all") return { paths: [base], label: where };
    return { paths: [`${base}/${t.section}`], label: `${where} · ${SECTION_LABEL[t.section]}` };
  }
  const s = await storyInfo(t.storyId);
  const section = t.section;
  if (s?.kind === "bible" && s.projectId) {
    const base = `p:${s.projectId}/bible`;
    const where = `${await projectName(s.projectId)} · Bibbia`;
    if ((BIBLE_SECTIONS as readonly string[]).includes(section)) return { paths: [`${base}/${section}`], label: `${where}: ${SECTION_LABEL[section]}` };
    return { paths: [base], label: where };
  }
  const base = s?.projectId ? `p:${s.projectId}/s:${t.storyId}` : `s:${t.storyId}`;
  const paths = [section === "all" ? base : `${base}/${section}`];
  if (s?.projectId && s.links.enabled) {
    const bible = `p:${s.projectId}/bible`;
    const inherited = (k: (typeof BIBLE_SECTIONS)[number]) => (k === "style" ? s.links.style : k === "narrative" ? s.links.narrative : true);
    if (section === "all") paths.push(bible);
    else if ((BIBLE_SECTIONS as readonly string[]).includes(section) && inherited(section as (typeof BIBLE_SECTIONS)[number])) paths.push(`${bible}/${section}`);
  }
  const where = `«${s?.title ?? t.storyId}»`;
  return { paths, label: section === "all" ? where : `${where} · ${SECTION_LABEL[section]}` };
}

const pathsOf = (l: Lease) => l.scopes.flatMap((s) => s.paths);

/** Il conflitto con un'altra sessione attiva che tiene uno di questi percorsi, se c'è. */
function conflictWith(r: Resolved, paths: string[], exceptId?: string): WorkConflict | undefined {
  for (const l of leases.values()) {
    if (l.status !== "active" || l.id === exceptId) continue;
    const held = l.scopes.filter((s) => s.paths.some((h) => paths.some((p) => overlaps(h, p)))).map((s) => s.label);
    if (held.length) return new WorkConflict(l, r.label, held);
  }
  return undefined;
}

/** La sessione che blocca queste scritture, se c'è (per le modifiche fatte a mano). */
export async function blockerOf(targets: WriteTarget[]): Promise<WorkConflict | undefined> {
  sweep();
  for (const t of targets) {
    const r = await resolve(t);
    const c = conflictWith(r, r.paths);
    if (c) return c;
  }
  return undefined;
}

/**
 * Aggiunge alla sessione gli ambiti delle scritture che non copre ancora.
 * Lancia WorkConflict se un ambito è di un'altra sessione; restituisce le
 * etichette degli ambiti aggiunti.
 */
async function extend(lease: Lease, targets: WriteTarget[]): Promise<string[]> {
  // prima si controlla tutto, poi si registra: un rifiuto non lascia ambiti presi a metà
  const wanted: { missing: string[]; label: string }[] = [];
  for (const t of targets) {
    const r = await resolve(t);
    const own = pathsOf(lease);
    const missing = r.paths.filter((p) => !own.some((held) => contains(held, p)));
    if (!missing.length) continue;
    const c = conflictWith(r, missing, lease.id);
    if (c) throw c;
    wanted.push({ missing, label: r.label });
  }
  const added: string[] = [];
  for (const { missing, label } of wanted) {
    const scope = lease.scopes.find((s) => s.label === label);
    if (scope) scope.paths.push(...missing.filter((p) => !scope.paths.includes(p)));
    else {
      lease.scopes.push({ label, paths: missing });
      lease.labels.push(label);
      added.push(label);
    }
  }
  return added;
}

// --- sessioni degli agent esterni

export type WorkSection = StorySection | "all" | "info" | "bible";
export const WORK_SECTIONS = [...STORY_SECTIONS, "all", "info", "bible"] as const;

export interface StartInput {
  /** per allargare una sessione già aperta */
  workId?: string;
  agent?: string;
  intent: string;
  projectId?: string;
  storyId?: string;
  sections?: WorkSection[];
}

/** Gli obiettivi dichiarati in work_start: le sezioni della storia, o del progetto se non c'è una storia. */
async function declared(input: StartInput): Promise<{ targets: WriteTarget[]; projectId?: string }> {
  const story = input.storyId ? await storyInfo(input.storyId) : undefined;
  if (input.storyId && !story) throw new Error(`Storia non trovata: ${input.storyId}`);
  const projectId = input.projectId ?? story?.projectId;
  if (projectId) await loadProject(projectId);
  const targets: WriteTarget[] = [];
  for (const section of input.sections ?? []) {
    if (section === "info" || section === "bible" || (section === "all" && !input.storyId)) {
      if (!projectId) throw new Error(`La sezione «${section}» è di un progetto: passa projectId`);
      targets.push({ projectId, section });
    } else {
      if (!input.storyId) throw new Error(`La sezione «${section}» è di una storia: passa storyId`);
      targets.push({ storyId: input.storyId, section });
    }
  }
  return { targets, projectId };
}

/** Apre (o allarga) una sessione di lavoro di un agent esterno. */
export async function startWork(input: StartInput): Promise<Lease> {
  sweep();
  if (input.workId) {
    const lease = requireActive(input.workId);
    const { targets } = await declared({ ...input, projectId: input.projectId ?? lease.projectId });
    const added = await extend(lease, targets);
    lease.lastSeen = nowIso();
    if (added.length) emit("extended", lease);
    await save();
    return lease;
  }
  if (!input.projectId && !input.storyId) throw new Error("Passa projectId o storyId: il progetto o la storia su cui lavori");
  const { targets, projectId } = await declared(input);
  const at = nowIso();
  const lease: Lease = {
    id: newId("work"),
    kind: "external",
    agent: input.agent?.trim() || "Agent esterno",
    intent: input.intent.trim(),
    projectId,
    storyId: input.storyId,
    scopes: [],
    labels: [],
    startedAt: at,
    lastSeen: at,
    status: "active",
  };
  // la sessione si registra solo se tutti gli ambiti sono liberi
  await extend(lease, targets);
  leases.set(lease.id, lease);
  emit("started", lease);
  await save();
  return lease;
}

/** La sessione esterna, se è ancora aperta; altrimenti un errore che dice cosa è successo. */
export function requireActive(workId: string): Lease {
  const lease = getLease(workId);
  if (!lease || lease.kind !== "external") throw new Error(`Sessione di lavoro sconosciuta: ${workId}. Aprine una con work_start.`);
  if (lease.status === "revoked") throw new Error(`L'utente ha tolto la sessione ${workId} dalla web app: fermati e chiedigli se e come proseguire.`);
  if (lease.status === "expired") throw new Error(`La sessione ${workId} è scaduta dopo ${IDLE_MS / 60_000} minuti senza chiamate: riaprila con work_start, ricontrollando lo stato con story_get.`);
  if (lease.status === "done") throw new Error(`La sessione ${workId} è già chiusa: aprine un'altra con work_start.`);
  return lease;
}

/** Una chiamata della sessione: la tiene viva e, se scrive fuori dagli ambiti presi, la allarga. */
export async function workCall(workId: string, targets: WriteTarget[]): Promise<string[]> {
  const lease = requireActive(workId);
  lease.lastSeen = nowIso();
  const added = targets.length ? await extend(lease, targets) : [];
  if (added.length) emit("extended", lease);
  void save();
  return added;
}

export async function finishWork(workId: string, summary: string): Promise<Lease> {
  const lease = requireActive(workId);
  end(lease, "done", summary.trim());
  await save();
  return lease;
}

/** L'utente toglie la sessione dalla web app. */
export async function revokeWork(workId: string): Promise<Lease> {
  const lease = getLease(workId);
  if (!lease || lease.kind !== "external" || lease.status !== "active") throw new Error(`Nessuna sessione aperta con id ${workId}`);
  end(lease, "revoked");
  await save();
  return lease;
}

// --- l'agent della web app: ambiti presi durante una risposta

/** Prende gli ambiti per una chiamata dell'agent della web app; lancia WorkConflict se sono occupati. */
export async function chatClaim(chat: { id: string; title: string; projectId?: string; storyId?: string }, targets: WriteTarget[]): Promise<void> {
  if (!targets.length) return;
  sweep();
  const id = `chat:${chat.id}`;
  const existing = leases.get(id);
  const at = nowIso();
  const lease: Lease = existing ?? {
    id,
    kind: "chat",
    agent: "Agent della web app",
    intent: chat.title,
    projectId: chat.projectId,
    storyId: chat.storyId,
    scopes: [],
    labels: [],
    startedAt: at,
    lastSeen: at,
    status: "active",
  };
  const added = await extend(lease, targets);
  lease.lastSeen = at;
  if (!existing) {
    leases.set(id, lease);
    emit("started", lease);
  } else if (added.length) emit("extended", lease);
}

/** Fine della risposta dell'agent della web app: lascia tutto. */
export function chatRelease(chatId: string): void {
  const lease = leases.get(`chat:${chatId}`);
  if (lease) end(lease, "done");
}
