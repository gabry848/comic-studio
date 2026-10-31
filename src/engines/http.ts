import sharp from "sharp";
import { EngineError } from "./types.js";

/**
 * Pezzi comuni ai motori a pagamento via HTTP (OpenRouter, xAI): chiamata
 * JSON con errori leggibili, tentativi sugli errori temporanei, formato
 * dell'immagine più vicino a quello chiesto e ritaglio alla misura esatta.
 */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function postJson<T>(
  provider: string,
  url: string,
  apiKey: string,
  body: unknown,
  opts: { timeoutMs: number; signal?: AbortSignal; headers?: Record<string, string> },
): Promise<T> {
  const timeout = AbortSignal.timeout(opts.timeoutMs);
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", ...opts.headers },
      body: JSON.stringify(body),
      signal: opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout,
    });
  } catch (e) {
    throw new EngineError(`Errore di rete verso ${provider}: ${(e as Error).message}`, true);
  }
  const text = await res.text();
  let json: T & { error?: { message?: string; code?: string | number } | string };
  try {
    json = JSON.parse(text);
  } catch {
    throw new EngineError(`Risposta ${provider} non valida (${res.status}): ${text.slice(0, 300)}`, res.status >= 500, res.status);
  }
  // OpenRouter può rispondere 200 con l'errore del fornitore nel corpo
  const err = typeof json.error === "string" ? json.error : json.error?.message;
  if (!res.ok || err) {
    const status = res.ok ? Number((json.error as { code?: number })?.code) || 502 : res.status;
    const msg = err ?? res.statusText;
    const hint = /safety|moderation|content policy|blocked/i.test(msg) ? " (bloccato dalla moderazione: riformula la descrizione)" : "";
    throw new EngineError(`${provider} ${status}: ${msg}${hint}`, status === 429 || status >= 500, status);
  }
  return json;
}

/** Ripete gli errori temporanei (rete, 429, 5xx) con attese crescenti. */
export async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (!(e instanceof EngineError && e.retryable) || attempt >= attempts) throw e;
      await sleep(2000 * attempt * attempt);
    }
  }
}

/** Il rapporto ammesso più vicino a quello chiesto, es. "2:3". */
export function nearestAspect(width: number, height: number, allowed: string[]): string {
  const want = Math.log(width / height);
  const ratio = (a: string) => {
    const [w, h] = a.split(":").map(Number);
    return Math.log(w! / h!);
  };
  return allowed.reduce((best, a) => (Math.abs(ratio(a) - want) < Math.abs(ratio(best) - want) ? a : best), allowed[0]!);
}

/** Porta l'immagine alla misura chiesta (il formato del provider è solo vicino): ritaglio centrato, PNG. */
export function fitImage(data: Buffer, width: number, height: number): Promise<Buffer> {
  return sharp(data).resize({ width, height, fit: "cover", position: "centre" }).png().toBuffer();
}

export const dataUrl = (r: { mime: string; data: Buffer }) => `data:${r.mime};base64,${r.data.toString("base64")}`;
