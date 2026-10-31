import { commit, estimateImageCostUsd, imageTier, reserve } from "../budget.js";
import { getConfig } from "../config.js";
import { dataUrl, fitImage, nearestAspect, postJson, withRetry } from "./http.js";
import { EngineError, type GenRequest, type GenResult, type ImageEngine } from "./types.js";

/**
 * Motore OpenRouter: un'unica chiave per molti modelli di immagini (Gemini
 * "Nano Banana", GPT Image, FLUX, Seedream, Grok...). Usa /chat/completions
 * con modalities e image_config; i riferimenti vanno come immagini del
 * messaggio. Il costo vero è quello che OpenRouter restituisce in usage.cost.
 */

interface ChatImagesResponse {
  choices?: { message?: { content?: string | null; images?: { image_url?: { url?: string } | string }[] } }[];
  usage?: { cost?: number; prompt_tokens?: number; completion_tokens?: number };
}

const ASPECTS = ["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"];

/** I modelli Gemini e GPT rispondono anche con testo; gli altri (FLUX, Seedream...) solo con l'immagine. */
const textToo = (model: string) => /^(google|openai)\//.test(model);

export class OpenRouterEngine implements ImageEngine {
  id = "openrouter" as const;
  supportsRefs = true;
  get concurrency() {
    return getConfig().openrouter.concurrency;
  }

  defaultModel(): string {
    return getConfig().openrouter.model;
  }

  async health() {
    const cfg = getConfig().openrouter;
    if (!cfg.apiKey) return { ok: false, detail: "OPENROUTER_API_KEY mancante: aggiungila nelle Impostazioni → Provider" };
    try {
      const res = await fetch(`${cfg.baseUrl}/key`, { headers: { Authorization: `Bearer ${cfg.apiKey}` }, signal: AbortSignal.timeout(15_000) });
      const body = (await res.json().catch(() => ({}))) as { data?: { usage?: number; limit?: number | null }; error?: { message?: string } };
      if (!res.ok) return { ok: false, detail: `OpenRouter ${res.status}: ${body.error?.message ?? res.statusText}` };
      const d = body.data;
      const credit = d?.limit ? `, credito usato $${(d.usage ?? 0).toFixed(2)} su $${d.limit.toFixed(2)}` : d?.usage !== undefined ? `, credito usato $${d.usage.toFixed(2)}` : "";
      return { ok: true, detail: `OpenRouter raggiungibile, modello ${cfg.model}${credit}` };
    } catch (e) {
      return { ok: false, detail: `OpenRouter non raggiungibile: ${(e as Error).message}` };
    }
  }

  async generate(req: GenRequest): Promise<GenResult> {
    const cfg = getConfig().openrouter;
    if (!cfg.apiKey) throw new EngineError("OPENROUTER_API_KEY mancante: aggiungila nelle Impostazioni → Provider");
    const model = req.model ?? this.defaultModel();
    const n = req.n ?? 1;
    const refs = req.refs.slice(0, 8);
    const estimate = estimateImageCostUsd({ width: req.width, height: req.height, quality: req.quality, n, refImages: refs.length, engine: "openrouter", model });
    const release = await reserve(estimate);
    try {
      const images: Buffer[] = [];
      let cost = 0;
      let known = true;
      // un'immagine per chiamata: n chiamate in fila
      for (let i = 0; i < n; i++) {
        const json = await withRetry(() => this.call(req, model, refs));
        const urls = (json.choices?.[0]?.message?.images ?? []).map((im) => (typeof im.image_url === "string" ? im.image_url : im.image_url?.url) ?? "");
        const b64 = urls.map((u) => u.match(/^data:[^;]+;base64,(.+)$/)?.[1]).find(Boolean);
        if (!b64) {
          const said = json.choices?.[0]?.message?.content?.trim();
          throw new EngineError(`Risposta OpenRouter senza immagini${said ? `: ${said.slice(0, 200)}` : ""}`, true);
        }
        images.push(await fitImage(Buffer.from(b64, "base64"), req.width, req.height));
        if (typeof json.usage?.cost === "number") cost += json.usage.cost;
        else known = false;
      }
      const costUsd = known ? cost : estimate;
      await commit({
        engine: "openrouter",
        model,
        op: refs.length > 0 ? `edit:${req.purpose}` : `generate:${req.purpose}`,
        storyId: req.meta?.storyId,
        target: req.meta?.target,
        costUsd,
      });
      return { images, mime: "image/png", engine: "openrouter", model, costUsd, width: req.width, height: req.height };
    } finally {
      release();
    }
  }

  private async call(req: GenRequest, model: string, refs: GenRequest["refs"], modalities = textToo(model) ? ["image", "text"] : ["image"]): Promise<ChatImagesResponse> {
    const cfg = getConfig().openrouter;
    const body = {
      model,
      messages: [{ role: "user", content: [{ type: "text", text: req.prompt }, ...refs.map((r) => ({ type: "image_url", image_url: { url: dataUrl(r) } }))] }],
      modalities,
      image_config: { aspect_ratio: nearestAspect(req.width, req.height, ASPECTS), image_size: imageTier(req.width, req.height, req.quality) },
      usage: { include: true },
      stream: false,
    };
    try {
      return await postJson<ChatImagesResponse>("OpenRouter", `${cfg.baseUrl}/chat/completions`, cfg.apiKey, body, {
        timeoutMs: cfg.timeoutMs,
        signal: req.signal,
        headers: { "X-Title": "Comic Studio" },
      });
    } catch (e) {
      // modello che non risponde nelle modalità chieste: si prova l'altra combinazione
      if (e instanceof EngineError && e.status === 400 && /modalit/i.test(e.message) && modalities.length === (textToo(model) ? 2 : 1))
        return this.call(req, model, refs, modalities.length === 2 ? ["image"] : ["image", "text"]);
      throw e;
    }
  }
}
