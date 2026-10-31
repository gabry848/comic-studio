import { commit, estimateImageCostUsd, imageTier, reserve } from "../budget.js";
import { getConfig } from "../config.js";
import { dataUrl, fitImage, nearestAspect, postJson, withRetry } from "./http.js";
import { EngineError, type GenRequest, type GenResult, type ImageEngine } from "./types.js";

/**
 * Motore xAI Grok Imagine (grok-imagine-image, grok-imagine-image-2.0).
 * - senza riferimenti: POST /images/generations
 * - con riferimenti:  POST /images/edits (fino a 5 immagini)
 * Prezzo a immagine; se la risposta dice il costo (cost_in_usd_ticks) vale quello.
 */

interface XaiImagesResponse {
  data?: { b64_json?: string }[];
  usage?: { cost_in_usd_ticks?: number };
}

const ASPECTS = ["1:1", "2:3", "3:2", "3:4", "4:3", "9:16", "16:9"];
/** Campi che non tutti i modelli accettano: se l'API li rifiuta si riprova senza. */
const OPTIONAL = ["aspect_ratio", "resolution"];

export class XaiEngine implements ImageEngine {
  id = "xai" as const;
  supportsRefs = true;
  get concurrency() {
    return getConfig().xai.concurrency;
  }

  defaultModel(): string {
    return getConfig().xai.model;
  }

  async health() {
    const cfg = getConfig().xai;
    if (!cfg.apiKey) return { ok: false, detail: "XAI_API_KEY mancante: aggiungila nelle Impostazioni → Provider" };
    try {
      const res = await fetch(`${cfg.baseUrl}/models`, { headers: { Authorization: `Bearer ${cfg.apiKey}` }, signal: AbortSignal.timeout(15_000) });
      if (res.ok) return { ok: true, detail: `xAI raggiungibile, modello ${cfg.model}` };
      const body = (await res.json().catch(() => ({}))) as { error?: string | { message?: string } };
      return { ok: false, detail: `xAI ${res.status}: ${(typeof body.error === "string" ? body.error : body.error?.message) ?? res.statusText}` };
    } catch (e) {
      return { ok: false, detail: `xAI non raggiungibile: ${(e as Error).message}` };
    }
  }

  async generate(req: GenRequest): Promise<GenResult> {
    const cfg = getConfig().xai;
    if (!cfg.apiKey) throw new EngineError("XAI_API_KEY mancante: aggiungila nelle Impostazioni → Provider");
    const model = req.model ?? this.defaultModel();
    const n = req.n ?? 1;
    const refs = req.refs.slice(0, 5);
    const estimate = estimateImageCostUsd({ width: req.width, height: req.height, quality: req.quality, n, refImages: refs.length, engine: "xai", model });
    const release = await reserve(estimate);
    try {
      const body: Record<string, unknown> = {
        model,
        prompt: req.prompt,
        n,
        response_format: "b64_json",
        aspect_ratio: nearestAspect(req.width, req.height, ASPECTS),
        resolution: imageTier(req.width, req.height, req.quality).toLowerCase(),
      };
      if (refs.length) body.images = refs.map((r) => ({ type: "image_url", url: dataUrl(r) }));
      const json = await withRetry(() => this.call(refs.length ? "/images/edits" : "/images/generations", body, req.signal));
      const raw = (json.data ?? []).flatMap((d) => (d.b64_json ? [Buffer.from(d.b64_json, "base64")] : []));
      if (raw.length === 0) throw new EngineError("Risposta xAI senza immagini");
      const images = await Promise.all(raw.map((b) => fitImage(b, req.width, req.height)));
      const ticks = json.usage?.cost_in_usd_ticks;
      const costUsd = typeof ticks === "number" ? ticks / 1e10 : estimate;
      await commit({
        engine: "xai",
        model,
        op: refs.length > 0 ? `edit:${req.purpose}` : `generate:${req.purpose}`,
        storyId: req.meta?.storyId,
        target: req.meta?.target,
        costUsd,
      });
      return { images, mime: "image/png", engine: "xai", model, costUsd, width: req.width, height: req.height };
    } finally {
      release();
    }
  }

  /** Se l'API rifiuta un campo facoltativo, o vuole un solo riferimento, si adatta e riprova. */
  private async call(route: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<XaiImagesResponse> {
    const cfg = getConfig().xai;
    try {
      return await postJson<XaiImagesResponse>("xAI", `${cfg.baseUrl}${route}`, cfg.apiKey, body, { timeoutMs: cfg.timeoutMs, signal });
    } catch (e) {
      if (!(e instanceof EngineError) || e.status !== 400 && e.status !== 422) throw e;
      const field = OPTIONAL.find((f) => f in body && e.message.includes(f));
      if (field) {
        const { [field]: _dropped, ...rest } = body;
        return this.call(route, rest, signal);
      }
      const images = body.images as { url: string }[] | undefined;
      if (images && /images/.test(e.message)) {
        const { images: _all, ...rest } = body;
        return this.call(route, { ...rest, image: images[0] }, signal);
      }
      throw e;
    }
  }
}
