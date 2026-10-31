import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { getConfig, ledgerEntries, listProjects, listTrash, loadProject, z } from "./core.js";

/**
 * Spesa della web app: le immagini stanno nel registro del core (ledger.json),
 * le risposte dei modelli di chat in un registro a parte (chat-ledger.jsonl,
 * una riga per risposta, anche dei sub-agent). Il report le unisce per
 * giorno, progetto e modello. Il registro della chat parte dalle chat già
 * salvate su disco, così la storia precedente non si perde.
 */

export const ChatUsage = z.object({
  at: z.string(),
  chatId: z.string(),
  projectId: z.string().optional(),
  storyId: z.string().optional(),
  /** "provider/modello" */
  model: z.string(),
  /** ruolo del sub-agent che ha risposto, se non è l'agent della chat */
  role: z.string().optional(),
  input: z.number().default(0),
  output: z.number().default(0),
  cacheRead: z.number().default(0),
  cacheWrite: z.number().default(0),
  costUsd: z.number(),
});
export type ChatUsage = z.infer<typeof ChatUsage>;

/** Forma minima dei messaggi di pi-ai che servono qui. */
interface AssistantLike {
  role: string;
  provider?: string;
  model?: string;
  timestamp?: number;
  usage?: { input?: number; output?: number; cacheRead?: number; cacheWrite?: number; cost?: { total?: number } };
}

const file = () => path.join(getConfig().dataDir, "chat-ledger.jsonl");
let ready: Promise<void> | undefined;
let chain: Promise<unknown> = Promise.resolve();

/** Voce del registro per una risposta del modello; undefined se non ha consumato niente. */
export function usageOf(m: AssistantLike, chat: { chatId: string; projectId?: string; storyId?: string; role?: string }): ChatUsage | undefined {
  const u = m.usage;
  if (m.role !== "assistant" || !u) return undefined;
  const costUsd = u.cost?.total ?? 0;
  if (!costUsd && !u.input && !u.output) return undefined;
  return {
    at: new Date(m.timestamp ?? Date.now()).toISOString(),
    ...chat,
    model: `${m.provider ?? "?"}/${m.model ?? "?"}`,
    input: u.input ?? 0,
    output: u.output ?? 0,
    cacheRead: u.cacheRead ?? 0,
    cacheWrite: u.cacheWrite ?? 0,
    costUsd,
  };
}

/** La prima volta ricostruisce il registro dalle conversazioni salvate. */
export function initUsageLedger(): Promise<void> {
  ready ??= (async () => {
    if (existsSync(file())) return;
    const dir = path.join(getConfig().dataDir, "chats");
    const lines: string[] = [];
    for (const f of existsSync(dir) ? await fs.readdir(dir) : []) {
      if (!f.endsWith(".json")) continue;
      try {
        const raw = JSON.parse(await fs.readFile(path.join(dir, f), "utf8")) as { meta: { id: string; projectId?: string; storyId?: string }; messages?: AssistantLike[] };
        for (const m of raw.messages ?? []) {
          const e = usageOf(m, { chatId: raw.meta.id, projectId: raw.meta.projectId, storyId: raw.meta.storyId });
          if (e) lines.push(JSON.stringify(e));
        }
      } catch {
        // chat rovinata: la saltiamo
      }
    }
    await fs.mkdir(path.dirname(file()), { recursive: true });
    await fs.writeFile(file(), lines.map((l) => `${l}\n`).join(""));
  })();
  return ready;
}

export async function recordChatUsage(entry: ChatUsage | undefined): Promise<void> {
  if (!entry) return;
  await initUsageLedger();
  chain = chain.then(() => fs.appendFile(file(), `${JSON.stringify(entry)}\n`)).catch((e) => console.error(`Registro della chat: ${(e as Error).message}`));
  await chain;
}

export async function chatUsageEntries(): Promise<ChatUsage[]> {
  await initUsageLedger();
  const text = existsSync(file()) ? await fs.readFile(file(), "utf8") : "";
  const seen = new Set<string>();
  const out: ChatUsage[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const e = ChatUsage.parse(JSON.parse(line));
      const key = `${e.chatId}|${e.at}|${e.costUsd}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(e);
    } catch {
      // riga rovinata
    }
  }
  return out;
}

// --- report

const NONE = "_none";
/** Giorno locale AAAA-MM-GG. */
const day = (d: Date | string) => new Date(d).toLocaleDateString("sv-SE");

/** Storia → progetto, anche per storie e progetti nel cestino; nomi dei progetti. */
async function projectIndex() {
  const storyProject = new Map<string, string>();
  const names = new Map<string, { name: string; deleted: boolean }>();
  for (const p of await listProjects()) {
    names.set(p.id, { name: p.name, deleted: false });
    const full = await loadProject(p.id).catch(() => undefined);
    for (const sid of [...(full?.storyIds ?? []), ...(full?.bibleId ? [full.bibleId] : [])]) storyProject.set(sid, p.id);
  }
  for (const t of await listTrash()) {
    if (!t.projectId) continue;
    if (t.kind === "project" && !names.has(t.projectId)) names.set(t.projectId, { name: t.name, deleted: true });
    for (const sid of [...t.storyIds, ...(t.bibleId ? [t.bibleId] : [])]) if (!storyProject.has(sid)) storyProject.set(sid, t.projectId);
  }
  return { storyProject, names };
}

interface Row {
  at: string;
  kind: "image" | "chat";
  projectId: string;
  model: string;
  usd: number;
}

const empty = () => ({ usd: 0, images: 0, chat: 0, imageCount: 0, chatCalls: 0 });
type Bucket = ReturnType<typeof empty>;
const add = (b: Bucket, r: Row) => {
  b.usd += r.usd;
  if (r.kind === "image") {
    b.images += r.usd;
    b.imageCount++;
  } else {
    b.chat += r.usd;
    b.chatCalls++;
  }
};
const round = (b: Bucket): Bucket => ({ ...b, usd: Number(b.usd.toFixed(4)), images: Number(b.images.toFixed(4)), chat: Number(b.chat.toFixed(4)) });

/** Spesa per giorno, progetto e modello; con projectId solo quel progetto. */
export async function spendingReport(opts: { projectId?: string; days?: number } = {}) {
  const days = Math.min(Math.max(opts.days ?? 30, 7), 365);
  const { storyProject, names } = await projectIndex();
  const rows: Row[] = [
    ...(await ledgerEntries()).map((e) => ({
      at: e.at,
      kind: "image" as const,
      projectId: (e.storyId && storyProject.get(e.storyId)) || NONE,
      model: `${e.engine}/${e.model}`,
      usd: e.costUsd,
    })),
    ...(await chatUsageEntries()).map((e) => ({
      at: e.at,
      kind: "chat" as const,
      projectId: e.projectId ?? ((e.storyId && storyProject.get(e.storyId)) || NONE),
      model: e.model,
      usd: e.costUsd,
    })),
  ];

  const projects = [...new Set(rows.map((r) => r.projectId))].map((id) => ({
    id,
    name: id === NONE ? "Senza progetto" : (names.get(id)?.name ?? "Progetto eliminato"),
    deleted: id !== NONE && (names.get(id)?.deleted ?? true),
  }));
  const mine = opts.projectId ? rows.filter((r) => r.projectId === opts.projectId) : rows;

  const now = new Date();
  const today = day(now);
  const since = (n: number) => day(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (n - 1)));
  const week = since(7);
  const month = today.slice(0, 7);
  const window = since(days);

  const totals = { today: empty(), week: empty(), month: empty(), all: empty(), window: empty() };
  const daily = new Map<string, { date: string; images: number; chat: number }>();
  for (let i = days - 1; i >= 0; i--) {
    const d = day(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i));
    daily.set(d, { date: d, images: 0, chat: 0 });
  }
  const byProject = new Map<string, Bucket>();
  const byModel = new Map<string, { kind: Row["kind"]; model: string; usd: number; count: number }>();

  for (const r of mine) {
    const d = day(r.at);
    add(totals.all, r);
    if (d === today) add(totals.today, r);
    if (d >= week) add(totals.week, r);
    if (d.startsWith(month)) add(totals.month, r);
    if (d >= window) {
      add(totals.window, r);
      const slot = daily.get(d);
      if (slot) slot[r.kind === "image" ? "images" : "chat"] += r.usd;
    }
    const p = byProject.get(r.projectId) ?? empty();
    add(p, r);
    byProject.set(r.projectId, p);
    const key = `${r.kind}:${r.model}`;
    const m = byModel.get(key) ?? { kind: r.kind, model: r.model, usd: 0, count: 0 };
    m.usd += r.usd;
    m.count++;
    byModel.set(key, m);
  }

  return {
    projects: projects.sort((a, b) => a.name.localeCompare(b.name)),
    days,
    totals: {
      today: round(totals.today),
      week: round(totals.week),
      month: round(totals.month),
      all: round(totals.all),
      window: round(totals.window),
      /** media al giorno sul periodo del grafico */
      perDay: Number((totals.window.usd / days).toFixed(4)),
    },
    daily: [...daily.values()].map((d) => ({ ...d, images: Number(d.images.toFixed(4)), chat: Number(d.chat.toFixed(4)) })),
    byProject: [...byProject.entries()]
      .map(([id, b]) => ({ id, name: projects.find((p) => p.id === id)!.name, deleted: projects.find((p) => p.id === id)!.deleted, ...round(b) }))
      .sort((a, b) => b.usd - a.usd),
    byModel: [...byModel.values()].map((m) => ({ ...m, usd: Number(m.usd.toFixed(4)) })).sort((a, b) => b.usd - a.usd),
    firstAt: mine.reduce<string | undefined>((min, r) => (!min || r.at < min ? r.at : min), undefined),
  };
}
