import { commit, costFromUsage, estimateImageCostUsd, imagePrice, PRICES, reserve, type OpenAIUsage } from "../budget.js";
import { getConfig } from "../config.js";
import { EngineError, type GenRequest, type GenResult, type ImageEngine, type Purpose } from "./types.js";

/**
 * Motore OpenAI GPT Image (2.5 Flare di default, Sunburst per le tavole intere).
 * - senza riferimenti: POST /images/generations
 * - con riferimenti:  POST /images/edits con fino a 16 immagini
 * Ogni chiamata passa dal controllo budget e viene registrata nel ledger.
 */

interface ImagesResponse {
  data?: { b64_json?: string }[];
  usage?: OpenAIUsage;
  output_format?: string;
  error?: { message?: string; code?: string; type?: string };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class OpenAIEngine implements ImageEngine {
  id = "openai" as const;
  supportsRefs = true;
  get concurrency() {
    return getConfig().openai.concurrency;
  }

  defaultModel(purpose: Purpose): string {
    const cfg = getConfig().openai;
    return purpose === "page" ? cfg.pageModel : cfg.model;
  }

  async health() {
    const cfg = getConfig().openai;
    if (!cfg.apiKey) return { ok: false, detail: "OPENAI_API_KEY mancante: aggiungila nelle Impostazioni → Provider" };
    try {
      const res = await fetch(`${cfg.baseUrl}/models/${encodeURIComponent(cfg.model)}`, {
        headers: { Authorization: `Bearer ${cfg.apiKey}` },
        signal: AbortSignal.timeout(15_000),
      });
      if (res.ok) return { ok: true, detail: `OpenAI raggiungibile, modello ${cfg.model} disponibile` };
      const body = (await res.json().catch(() => ({}))) as ImagesResponse;
      return { ok: false, detail: `OpenAI ${res.status}: ${body.error?.message ?? res.statusText}` };
    } catch (e) {
      return { ok: false, detail: `OpenAI non raggiungibile: ${(e as Error).message}` };
    }
  }

  async generate(req: GenRequest): Promise<GenResult> {
    const cfg = getConfig().openai;
    if (!cfg.apiKey) throw new EngineError("OPENAI_API_KEY mancante: aggiungila nelle Impostazioni → Provider");
    const model = req.model ?? this.defaultModel(req.purpose);
    const n = req.n ?? 1;
    const estimate = estimateImageCostUsd({
      width: req.width,
      height: req.height,
      quality: req.quality,
      n,
      refImages: req.refs.length,
      promptChars: req.prompt.length,
      engine: "openai",
      model,
    });
    const release = await reserve(estimate);
    try {
      const json = await this.callWithRetry(req, model, n);
      const images: Buffer[] = (json.data ?? []).flatMap((d) => (d.b64_json ? [Buffer.from(d.b64_json, "base64")] : []));
      if (images.length === 0) throw new EngineError("Risposta OpenAI senza immagini");
      const price = imagePrice("openai", model);
      const cost = costFromUsage(json.usage, price?.kind === "tokens" ? price : PRICES) ?? estimate;
      await commit({
        engine: "openai",
        model,
        op: req.refs.length > 0 ? `edit:${req.purpose}` : `generate:${req.purpose}`,
        storyId: req.meta?.storyId,
        target: req.meta?.target,
        costUsd: cost,
        usage: json.usage,
      });
      return {
        images,
        mime: "image/png",
        engine: "openai",
        model,
        costUsd: cost,
        width: req.width,
        height: req.height,
        usage: json.usage,
      };
    } finally {
      release();
    }
  }

  private async callWithRetry(req: GenRequest, model: string, n: number): Promise<ImagesResponse> {
    let lastErr: unknown;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        return req.refs.length > 0 ? await this.edit(req, model, n) : await this.create(req, model, n);
      } catch (e) {
        lastErr = e;
        if (e instanceof EngineError && e.retryable && attempt < 3) {
          await sleep(2000 * attempt * attempt);
          continue;
        }
        throw e;
      }
    }
    throw lastErr;
  }

  private commonFields(req: GenRequest, model: string, n: number) {
    return {
      model,
      prompt: req.prompt,
      size: `${req.width}x${req.height}`,
      quality: req.quality,
      n,
      output_format: "png",
      moderation: getConfig().openai.moderation,
    };
  }

  private async create(req: GenRequest, model: string, n: number): Promise<ImagesResponse> {
    return this.post("/images/generations", JSON.stringify(this.commonFields(req, model, n)), "application/json", req.signal);
  }

  /**
   * Con riferimenti dell'autore (model sheet e luoghi) chiede la massima fedeltà
   * alle immagini; se il modello non conosce il parametro riprova senza.
   */
  private async edit(req: GenRequest, model: string, n: number): Promise<ImagesResponse> {
    const fields = this.commonFields(req, model, n);
    const fidelity = getConfig().openai.inputFidelity;
    if (fidelity === "off" || (req.purpose !== "character" && req.purpose !== "location")) return this.editRequest(req, fields);
    try {
      return await this.editRequest(req, { ...fields, input_fidelity: fidelity });
    } catch (e) {
      if (e instanceof EngineError && e.status === 400 && /input_fidelity/i.test(e.message)) return this.editRequest(req, fields);
      throw e;
    }
  }

  private async editRequest(req: GenRequest, fields: Record<string, unknown>): Promise<ImagesResponse> {
    const images = req.refs.slice(0, 16).map((r) => ({
      image_url: `data:${r.mime};base64,${r.data.toString("base64")}`,
    }));
    try {
      return await this.post("/images/edits", JSON.stringify({ ...fields, images }), "application/json", req.signal);
    } catch (e) {
      // Alcune versioni dell'endpoint accettano solo multipart con image[]
      if (e instanceof EngineError && e.status === 400 && /multipart|content-type|image\[\]|unrecognized|unknown parameter/i.test(e.message)) {
        const form = new FormData();
        for (const [k, v] of Object.entries(fields)) form.append(k, String(v));
        req.refs.slice(0, 16).forEach((r, i) => {
          const ext = r.mime.split("/")[1];
          form.append("image[]", new Blob([new Uint8Array(r.data)], { type: r.mime }), `ref${i + 1}.${ext}`);
        });
        return this.post("/images/edits", form, undefined, req.signal);
      }
      throw e;
    }
  }

  private async post(
    route: string,
    body: string | FormData,
    contentType: string | undefined,
    signal?: AbortSignal,
  ): Promise<ImagesResponse> {
    const cfg = getConfig().openai;
    const timeout = AbortSignal.timeout(cfg.timeoutMs);
    const headers: Record<string, string> = { Authorization: `Bearer ${cfg.apiKey}` };
    if (contentType) headers["Content-Type"] = contentType;
    let res: Response;
    try {
      res = await fetch(`${cfg.baseUrl}${route}`, {
        method: "POST",
        headers,
        body,
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (e) {
      throw new EngineError(`Errore di rete verso OpenAI: ${(e as Error).message}`, true);
    }
    const text = await res.text();
    let json: ImagesResponse;
    try {
      json = JSON.parse(text) as ImagesResponse;
    } catch {
      throw new EngineError(`Risposta OpenAI non valida (${res.status}): ${text.slice(0, 300)}`, res.status >= 500, res.status);
    }
    if (!res.ok) {
      const msg = json.error?.message ?? res.statusText;
      const retryable = res.status === 429 || res.status >= 500;
      const hint =
        json.error?.code === "moderation_blocked" || /safety|moderation/i.test(msg)
          ? " (bloccato dalla moderazione: riformula la descrizione della vignetta)"
          : "";
      throw new EngineError(`OpenAI ${res.status}: ${msg}${hint}`, retryable, res.status);
    }
    return json;
  }
}
