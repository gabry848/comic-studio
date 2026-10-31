import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { getConfig, getEngine, z, type EngineId } from "./core.js";
import { isConfigured } from "./agent/models.js";

/**
 * Provider dei modelli (chat e immagini) e le loro chiavi API. Una chiave
 * si può dare dal file .env oppure dalle Impostazioni: quelle salvate qui
 * stanno in <dataDir>/secrets.json (solo leggibile dall'utente), passano
 * nell'ambiente del processo e non tornano mai all'interfaccia, che ne vede
 * solo le ultime cifre. Togliendola si torna a quella del .env, se c'è.
 */

export const PROVIDERS = [
  { id: "openai", label: "OpenAI", env: "OPENAI_API_KEY", chat: true, images: true, keysUrl: "https://platform.openai.com/api-keys" },
  { id: "anthropic", label: "Anthropic", env: "ANTHROPIC_API_KEY", chat: true, images: false, keysUrl: "https://console.anthropic.com/settings/keys" },
  { id: "openrouter", label: "OpenRouter", env: "OPENROUTER_API_KEY", chat: true, images: true, keysUrl: "https://openrouter.ai/settings/keys" },
  { id: "xai", label: "xAI Grok", env: "XAI_API_KEY", chat: true, images: true, keysUrl: "https://console.x.ai" },
] as const;
export type ProviderId = (typeof PROVIDERS)[number]["id"];
export const ProviderIdEnum = z.enum(PROVIDERS.map((p) => p.id) as [ProviderId, ...ProviderId[]]);

const Secrets = z.object({ keys: z.record(z.string(), z.string()).default({}) });

const file = () => path.join(getConfig().dataDir, "secrets.json");
/** Valori del .env o della shell prima che le chiavi salvate li coprissero. */
const fromEnv = new Map<string, string | undefined>();
let saved: Record<string, string> | undefined;

const provider = (id: ProviderId) => PROVIDERS.find((p) => p.id === id)!;

async function load(): Promise<Record<string, string>> {
  if (saved) return saved;
  saved = existsSync(file()) ? Secrets.parse(JSON.parse(await fs.readFile(file(), "utf8"))).keys : {};
  for (const p of PROVIDERS) {
    fromEnv.set(p.env, process.env[p.env]);
    if (saved[p.id]) process.env[p.env] = saved[p.id];
  }
  return saved;
}

/** All'avvio: le chiavi salvate entrano nell'ambiente. */
export async function loadProviderKeys(): Promise<void> {
  await load();
}

/** Salva (o, con null, toglie) la chiave di un provider. */
export async function setProviderKey(id: ProviderId, key: string | null): Promise<void> {
  const keys = await load();
  const p = provider(id);
  if (key) {
    keys[id] = key.trim();
    process.env[p.env] = keys[id];
  } else {
    delete keys[id];
    const original = fromEnv.get(p.env);
    if (original === undefined) delete process.env[p.env];
    else process.env[p.env] = original;
  }
  // file temporaneo creato già leggibile solo dall'utente, poi rinominato
  await fs.mkdir(path.dirname(file()), { recursive: true });
  const tmp = `${file()}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify({ keys }, null, 2), { mode: 0o600 });
  await fs.rename(tmp, file());
}

const mask = (key: string) => (key.length > 8 ? `…${key.slice(-4)}` : "…");

export async function listProviders() {
  const keys = await load();
  return Promise.all(
    PROVIDERS.map(async (p) => {
      const key = process.env[p.env];
      return {
        id: p.id,
        label: p.label,
        env: p.env,
        chat: p.chat,
        images: p.images,
        keysUrl: p.keysUrl,
        /** app = salvata dalle Impostazioni, env = dal file .env o dalla shell */
        source: keys[p.id] ? ("app" as const) : key ? ("env" as const) : ("none" as const),
        hint: key ? mask(key) : undefined,
        chatReady: p.chat ? await isConfigured(p.id) : false,
      };
    }),
  );
}

/**
 * Prova la chiave con una chiamata gratuita al provider (elenco dei modelli,
 * o il credito per OpenRouter). Non genera niente e non costa nulla.
 */
export async function testProvider(id: ProviderId): Promise<{ ok: boolean; detail: string }> {
  await load();
  if (id === "openai" || id === "openrouter" || id === "xai") return getEngine(id as EngineId).health();
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return { ok: false, detail: "ANTHROPIC_API_KEY mancante" };
  try {
    const res = await fetch("https://api.anthropic.com/v1/models?limit=1", {
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01" },
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok) return { ok: true, detail: "Anthropic raggiungibile, chiave valida" };
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    return { ok: false, detail: `Anthropic ${res.status}: ${body.error?.message ?? res.statusText}` };
  } catch (e) {
    return { ok: false, detail: `Anthropic non raggiungibile: ${(e as Error).message}` };
  }
}
