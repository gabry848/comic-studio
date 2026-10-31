import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { getConfig, type EngineId, type Quality } from "./config.js";

/**
 * Registro spese e limite di budget. Ogni chiamata a un motore a pagamento
 * passa da qui: prima `reserve()` (blocca se si sforerebbe il budget), poi
 * `commit()` con il costo reale (dai token restituiti dall'API, o quello
 * che il provider dichiara; altrimenti la stima del listino).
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

/** Motori che costano: gli altri girano in locale o sono finti. */
export const PAID_ENGINES: EngineId[] = ["openai", "openrouter", "xai"];
export const isPaidEngine = (engine: EngineId | string) => (PAID_ENGINES as string[]).includes(engine);

/**
 * Listino delle immagini: a token (GPT Image) o a immagine (gli altri).
 * `large` è il prezzo a 2K, `ref` quello di ogni immagine di riferimento.
 * Sono prezzi di listino copiati a mano: il costo vero arriva dal provider.
 */
export type ImagePrice =
  | { kind: "tokens"; textInput: number; imageInput: number; imageOutput: number; outputTokens1MP: Record<Quality, number> }
  | { kind: "image"; standard: number; large?: number; ref?: number };

const GPT_IMAGE_1_TOKENS: Record<Quality, number> = { low: 272, medium: 1056, high: 4160, xhigh: 4160, max: 4160 };

/** Modelli per prefisso; per OpenRouter l'id ha davanti il fornitore (es. "google/"). */
const IMAGE_PRICES: { match: RegExp; price: ImagePrice }[] = [
  { match: /^(openai\/)?gpt-image-2/, price: { kind: "tokens", ...PRICES, outputTokens1MP: OUTPUT_TOKENS_1MP } },
  { match: /^(openai\/)?gpt-image-1-mini/, price: { kind: "tokens", textInput: 2, imageInput: 2.5, imageOutput: 8, outputTokens1MP: GPT_IMAGE_1_TOKENS } },
  { match: /^(openai\/)?gpt-image-1/, price: { kind: "tokens", textInput: 5, imageInput: 10, imageOutput: 40, outputTokens1MP: GPT_IMAGE_1_TOKENS } },
  { match: /^(x-ai\/)?grok-imagine-image-2/, price: { kind: "image", standard: 0.04, ref: 0.002 } },
  { match: /^(x-ai\/)?grok-imagine-image$/, price: { kind: "image", standard: 0.02, ref: 0.002 } },
  { match: /^google\/gemini-3\.1-flash-lite-image/, price: { kind: "image", standard: 0.034 } },
  { match: /^google\/gemini-3\.1-flash-image/, price: { kind: "image", standard: 0.067, large: 0.101, ref: 0.0006 } },
  { match: /^google\/gemini-3-pro-image/, price: { kind: "image", standard: 0.134, ref: 0.0011 } },
  { match: /^google\/gemini-2\.5-flash-image/, price: { kind: "image", standard: 0.039, ref: 0.0004 } },
  { match: /^bytedance-seed\/seedream-4\.5/, price: { kind: "image", standard: 0.04 } },
  { match: /^black-forest-labs\/flux\.2-pro/, price: { kind: "image", standard: 0.03, large: 0.06 } },
  { match: /^black-forest-labs\/flux\.2-max/, price: { kind: "image", standard: 0.07, large: 0.14 } },
  { match: /^black-forest-labs\/flux\.2-flex/, price: { kind: "image", standard: 0.06, large: 0.12 } },
  { match: /^black-forest-labs\/flux\.2-klein/, price: { kind: "image", standard: 0.014, large: 0.028 } },
];

/** Prezzo usato per riservare il budget quando il modello non è nel listino: prudente. */
const UNKNOWN_IMAGE_USD = 0.1;

/** Modello che un motore usa se non se ne sceglie uno. */
export function defaultImageModel(engine: EngineId): string {
  const cfg = getConfig();
  if (engine === "openai") return cfg.openai.model;
  if (engine === "openrouter") return cfg.openrouter.model;
  if (engine === "xai") return cfg.xai.model;
  return engine === "drawthings" ? cfg.drawthings.model : engine;
}

/** Listino del modello; undefined se è gratis (motore locale) o non è nel listino. */
export function imagePrice(engine: EngineId, model = defaultImageModel(engine)): ImagePrice | undefined {
  if (!isPaidEngine(engine)) return undefined;
  return IMAGE_PRICES.find((p) => p.match.test(model))?.price;
}

/** Fascia di risoluzione chiesta ai motori a immagine: 2K per le qualità alte o i formati grandi. */
export function imageTier(width: number, height: number, quality: Quality): "1K" | "2K" {
  return quality === "high" || quality === "xhigh" || quality === "max" || Math.max(width, height) > 1600 ? "2K" : "1K";
}

export function estimateImageCostUsd(opts: {
  width: number;
  height: number;
  quality: Quality;
  n?: number;
  refImages?: number;
  promptChars?: number;
  /** motore e modello: di default quelli delle impostazioni */
  engine?: EngineId;
  model?: string;
}): number {
  const engine = opts.engine ?? getConfig().engine;
  if (!isPaidEngine(engine)) return 0;
  const price = imagePrice(engine, opts.model);
  const n = opts.n ?? 1;
  const refs = opts.refImages ?? 0;
  if (!price) return UNKNOWN_IMAGE_USD * n;
  if (price.kind === "image") {
    const each = imageTier(opts.width, opts.height, opts.quality) === "2K" ? (price.large ?? price.standard) : price.standard;
    return each * n + refs * (price.ref ?? 0);
  }
  const area = (opts.width * opts.height) / (1024 * 1024);
  const out = price.outputTokens1MP[opts.quality] * area * n;
  // stima prudente: ~1.100 token per immagine di riferimento
  const refIn = refs * 1100;
  const textIn = (opts.promptChars ?? 1500) / 3.5;
  return (out * price.imageOutput + refIn * price.imageInput + textIn * price.textInput) / 1e6;
}

export interface OpenAIUsage {
  input_tokens?: number;
  output_tokens?: number;
  input_tokens_details?: { text_tokens?: number; image_tokens?: number };
}

export function costFromUsage(usage: OpenAIUsage | undefined, price: Pick<typeof PRICES, keyof typeof PRICES> = PRICES): number | undefined {
  if (!usage || usage.output_tokens === undefined) return undefined;
  const text = usage.input_tokens_details?.text_tokens ?? usage.input_tokens ?? 0;
  const image = usage.input_tokens_details?.image_tokens ?? 0;
  return (
    (text * price.textInput + image * price.imageInput + usage.output_tokens * price.imageOutput) / 1e6
  );
}

export interface LedgerEntry {
  at: string;
  engine: string;
  model: string;
  op: string;
  storyId?: string;
  target?: string;
  costUsd: number;
  usage?: unknown;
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

/** Tutte le voci del registro spese, dalla più vecchia. */
export async function ledgerEntries(): Promise<LedgerEntry[]> {
  return (await readLedger()).entries;
}

/** Costo medio reale di un'immagine con questo motore e modello, dalle ultime voci del registro. */
export async function imageCostHistory(engine: string, model: string, last = 50): Promise<{ count: number; avgUsd: number } | undefined> {
  const mine = (await readLedger()).entries.filter((e) => e.engine === engine && e.model === model).slice(-last);
  if (!mine.length) return undefined;
  return { count: mine.length, avgUsd: Number((mine.reduce((a, e) => a + e.costUsd, 0) / mine.length).toFixed(4)) };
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
