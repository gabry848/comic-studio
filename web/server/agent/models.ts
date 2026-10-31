import { createModels, getSupportedThinkingLevels, type Model, type Provider } from "@earendil-works/pi-ai";
import { anthropicProvider } from "@earendil-works/pi-ai/providers/anthropic";
import { openaiProvider } from "@earendil-works/pi-ai/providers/openai";
import { openrouterProvider } from "@earendil-works/pi-ai/providers/openrouter";
import { xaiProvider } from "@earendil-works/pi-ai/providers/xai";

/**
 * Modelli di chat disponibili per l'agent: OpenAI, Anthropic, xAI e OpenRouter
 * tramite pi-ai. Le chiavi arrivano dall'ambiente (.env del progetto o di work_dir):
 * la web app non le vede e non le salva mai.
 */

export const CHAT_PROVIDERS = ["anthropic", "openai", "xai", "openrouter"] as const;

/** Modelli proposti per primi quando non c'è una scelta salvata, per provider. */
const PREFERRED: Record<string, string[]> = {
  anthropic: ["claude-sonnet-5-5", "claude-opus-5-5", "claude-sonnet-4-6"],
  openai: ["gpt-6.1-terra", "gpt-6.1-sol", "gpt-5.5"],
  xai: ["grok-4.7", "grok-4"],
  openrouter: ["anthropic/claude-sonnet-5-5", "openai/gpt-5.6"],
};

/**
 * Modelli che l'API del provider offre già ma che il catalogo di pi-ai non ha
 * ancora: i metadati (limiti, prezzi, livelli di ragionamento) sono copiati dal
 * modello indicato in `like`, quindi sono una stima finché pi-ai non li aggiunge.
 */
const EXTRA_MODELS: { provider: string; id: string; name: string; like: string }[] = [
  { provider: "openai", id: "gpt-6.1-terra", name: "GPT-6.1 Terra", like: "gpt-5.6-terra" },
];

function withExtraModels<T extends Provider<any>>(base: T): T {
  const catalog = base.getModels();
  const extra = EXTRA_MODELS.filter((e) => e.provider === base.id && !catalog.some((m) => m.id === e.id)).flatMap((e) => {
    const like = catalog.find((m) => m.id === e.like);
    return like ? [{ ...like, id: e.id, name: e.name }] : [];
  });
  if (!extra.length) return base;
  const p = Object.create(base) as T & { getAllModels?: () => readonly unknown[] };
  p.getModels = () => [...base.getModels(), ...extra];
  if (base.getAllModels) p.getAllModels = () => [...base.getAllModels!(), ...extra];
  return p;
}

/** Modelli mostrati nella scelta, per provider (gli altri restano utilizzabili se già scelti). */
const VISIBLE: Partial<Record<string, string[]>> = {
  openai: ["gpt-6.1-terra", "gpt-6.1-luna", "gpt-6.1-sol"],
};
const visible = (m: Model<any>) => !VISIBLE[m.provider] || VISIBLE[m.provider]!.includes(m.id);

export const models = createModels();
models.setProvider(anthropicProvider());
models.setProvider(withExtraModels(openaiProvider()));
models.setProvider(xaiProvider());
models.setProvider(openrouterProvider());

/** Per i test: registra un provider in più (es. il faux provider di pi-ai). */
export function registerProvider(p: Provider<any>): void {
  models.setProvider(p);
}

export interface ModelInfo {
  ref: string;
  id: string;
  name: string;
  reasoning: boolean;
  vision: boolean;
  thinkingLevels: string[];
  /** USD per milione di token, dal catalogo di pi-ai */
  cost: { input: number; output: number };
  contextWindow?: number;
}

export async function isConfigured(provider: string): Promise<boolean> {
  try {
    return (await models.getAuth(provider)) !== undefined;
  } catch {
    return false;
  }
}

function info(m: Model<any>): ModelInfo {
  return {
    ref: `${m.provider}/${m.id}`,
    id: m.id,
    name: m.name ?? m.id,
    reasoning: Boolean(m.reasoning),
    vision: m.input.includes("image"),
    thinkingLevels: m.reasoning ? [...new Set(["off", ...getSupportedThinkingLevels(m)])] : ["off"],
    cost: { input: m.cost?.input ?? 0, output: m.cost?.output ?? 0 },
    contextWindow: m.contextWindow,
  };
}

export async function listChatModels() {
  const out = [];
  for (const p of models.getProviders()) {
    const id = p.id;
    if (!(CHAT_PROVIDERS as readonly string[]).includes(id) && !id.startsWith("faux")) continue;
    out.push({ provider: id, configured: await isConfigured(id), models: models.getModels(id).filter(visible).map(info) });
  }
  return out;
}

/** "provider/id" → modello; l'id può contenere "/" (OpenRouter). */
export function resolveModel(ref: string): Model<any> {
  const i = ref.indexOf("/");
  const m = i > 0 ? models.getModel(ref.slice(0, i), ref.slice(i + 1)) : undefined;
  if (!m) throw new Error(`Modello sconosciuto: ${ref}`);
  return m;
}

/** Modello di default: quello scelto, altrimenti il preferito del primo provider configurato. */
export async function defaultModelRef(saved?: string): Promise<string> {
  if (saved) {
    try {
      resolveModel(saved);
      return saved;
    } catch {
      // modello non più nel catalogo: si sceglie un altro
    }
  }
  for (const p of [...CHAT_PROVIDERS, ...models.getProviders().map((x) => x.id).filter((id) => id.startsWith("faux"))]) {
    if (!(await isConfigured(p))) continue;
    const list = models.getModels(p).filter(visible);
    const pick = PREFERRED[p]?.map((id) => list.find((m) => m.id === id)).find(Boolean) ?? list[0];
    if (pick) return `${pick.provider}/${pick.id}`;
  }
  throw new Error("Nessun provider di chat configurato: aggiungi OPENAI_API_KEY, ANTHROPIC_API_KEY, XAI_API_KEY o OPENROUTER_API_KEY nel file .env");
}

/** Livello di ragionamento valido per il modello (scende al più vicino se non è supportato). */
export function clampEffort(m: Model<any>, effort: string | undefined): string {
  const levels = info(m).thinkingLevels;
  if (!effort || !m.reasoning) return m.reasoning ? (levels.includes("medium") ? "medium" : levels.at(-1)!) : "off";
  if (levels.includes(effort)) return effort;
  const order = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];
  const wanted = order.indexOf(effort);
  return levels.reduce((best, l) => (Math.abs(order.indexOf(l) - wanted) < Math.abs(order.indexOf(best) - wanted) ? l : best), levels[0]!);
}
