import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { getConfig, type Quality } from "./config.js";

/**
 * Registro spese e limite di budget. Ogni chiamata a un motore a pagamento
 * passa da qui: prima `reserve()` (blocca se si sforerebbe il budget), poi
 * `commit()` con il costo reale calcolato dai token restituiti dall'API.
 */

// Prezzi per milione di token (USD), famiglia GPT Image 2 / 2.5.
export const PRICES = {
  textInput: 5,
  imageInput: 8,
  imageOutput: 30,
};

// Token di output stimati per un'immagine 1024x1024 per qualità (GPT Image 2.5).
const OUTPUT_TOKENS_1MP: Record<Quality, number> = {
  low: 196,
  medium: 439,
  high: 1756,
  xhigh: 3512,
  max: 7024,
};

export function estimateImageCostUsd(opts: {
  width: number;
  height: number;
  quality: Quality;
  n?: number;
  refImages?: number;
  promptChars?: number;
}): number {
  const area = (opts.width * opts.height) / (1024 * 1024);
  const out = OUTPUT_TOKENS_1MP[opts.quality] * area * (opts.n ?? 1);
  // stima prudente: ~1.100 token per immagine di riferimento
  const refIn = (opts.refImages ?? 0) * 1100;
  const textIn = (opts.promptChars ?? 1500) / 3.5;
  return (out * PRICES.imageOutput + refIn * PRICES.imageInput + textIn * PRICES.textInput) / 1e6;
}

export interface OpenAIUsage {
  input_tokens?: number;
  output_tokens?: number;
  input_tokens_details?: { text_tokens?: number; image_tokens?: number };
}

export function costFromUsage(usage: OpenAIUsage | undefined): number | undefined {
  if (!usage || usage.output_tokens === undefined) return undefined;
  const text = usage.input_tokens_details?.text_tokens ?? usage.input_tokens ?? 0;
  const image = usage.input_tokens_details?.image_tokens ?? 0;
  return (
    (text * PRICES.textInput + image * PRICES.imageInput + usage.output_tokens * PRICES.imageOutput) / 1e6
  );
}

interface LedgerEntry {
  at: string;
  engine: string;
  model: string;
  op: string;
  storyId?: string;
  target?: string;
  costUsd: number;
  usage?: OpenAIUsage;
}

interface Ledger {
  entries: LedgerEntry[];
}

let reserved = 0;
let writeChain: Promise<unknown> = Promise.resolve();

async function readLedger(): Promise<Ledger> {
  const file = getConfig().ledgerFile;
  if (!existsSync(file)) return { entries: [] };
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as Ledger;
  } catch {
    return { entries: [] };
  }
}

export async function spentUsd(): Promise<number> {
  const l = await readLedger();
  return l.entries.reduce((a, e) => a + e.costUsd, 0);
}

export class BudgetExceededError extends Error {}

/** Riserva budget per una chiamata. Restituisce una funzione per rilasciarlo. */
export async function reserve(estimateUsd: number): Promise<() => void> {
  const cfg = getConfig();
  const spent = await spentUsd();
  if (spent + reserved + estimateUsd > cfg.budgetUsd) {
    throw new BudgetExceededError(
      `Budget esaurito: spesi $${spent.toFixed(3)} (+$${reserved.toFixed(3)} in corso) su $${cfg.budgetUsd.toFixed(2)}; la chiamata stimata costa $${estimateUsd.toFixed(3)}. Aumenta COMIC_BUDGET_USD se vuoi continuare.`,
    );
  }
  reserved += estimateUsd;
  let released = false;
  return () => {
    if (!released) {
      released = true;
      reserved = Math.max(0, reserved - estimateUsd);
    }
  };
}

export async function commit(entry: Omit<LedgerEntry, "at">): Promise<void> {
  const cfg = getConfig();
  writeChain = writeChain.then(async () => {
    const l = await readLedger();
    l.entries.push({ ...entry, at: new Date().toISOString() });
    await fs.mkdir(path.dirname(cfg.ledgerFile), { recursive: true });
    const tmp = `${cfg.ledgerFile}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(l, null, 2));
    await fs.rename(tmp, cfg.ledgerFile);
  });
  await writeChain;
}

/** Spesa registrata di una storia; purposes limita alle generazioni di quel tipo (es. ["panel", "page"]). */
export async function storySpend(storyId: string, purposes?: string[]): Promise<number> {
  const l = await readLedger();
  const total = l.entries
    .filter((e) => e.storyId === storyId && (!purposes || purposes.includes(e.op.split(":")[1] ?? "")))
    .reduce((a, e) => a + e.costUsd, 0);
  return Number(total.toFixed(4));
}

export async function budgetStatus() {
  const cfg = getConfig();
  const l = await readLedger();
  const byModel: Record<string, { calls: number; usd: number }> = {};
  const byStory: Record<string, number> = {};
  for (const e of l.entries) {
    const k = `${e.engine}:${e.model}`;
    byModel[k] ??= { calls: 0, usd: 0 };
    byModel[k].calls++;
    byModel[k].usd += e.costUsd;
    if (e.storyId) byStory[e.storyId] = (byStory[e.storyId] ?? 0) + e.costUsd;
  }
  const spent = l.entries.reduce((a, e) => a + e.costUsd, 0);
  return {
    limitUsd: cfg.budgetUsd,
    spentUsd: Number(spent.toFixed(4)),
    remainingUsd: Number(Math.max(0, cfg.budgetUsd - spent).toFixed(4)),
    inFlightUsd: Number(reserved.toFixed(4)),
    calls: l.entries.length,
    byModel,
    byStory,
  };
}
