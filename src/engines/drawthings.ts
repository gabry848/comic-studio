import { randomInt } from "node:crypto";
import { getConfig } from "../config.js";
import { EngineError, type GenRequest, type GenResult, type ImageEngine } from "./types.js";

/**
 * Motore Draw Things tramite il suo "API Server" HTTP (compatibile
 * Automatic1111: /sdapi/v1/txt2img). Va attivato in Draw Things:
 * Impostazioni > API Server > HTTP, porta 7860. Usa il modello caricato
 * (es. RayFlux v3.0). Solo testo → immagine: niente riferimenti.
 */

export class DrawThingsEngine implements ImageEngine {
  id = "drawthings" as const;
  supportsRefs = false;
  concurrency = 1;

  defaultModel(): string {
    return getConfig().drawthings.model;
  }

  async health() {
    const { url } = getConfig().drawthings;
    try {
      const res = await fetch(`${url}/`, { signal: AbortSignal.timeout(5000) });
      return { ok: res.status < 500, detail: `Draw Things API su ${url} (HTTP ${res.status})` };
    } catch (e) {
      return {
        ok: false,
        detail: `Draw Things non raggiungibile su ${url}: attiva Impostazioni > API Server (HTTP). ${(e as Error).message}`,
      };
    }
  }

  async generate(req: GenRequest): Promise<GenResult> {
    const cfg = getConfig().drawthings;
    const n = req.n ?? 1;
    const payload = {
      prompt: req.prompt,
      negative_prompt: "text, letters, watermark, speech bubble, signature, blurry, deformed hands",
      width: req.width,
      height: req.height,
      steps: cfg.steps,
      seed: req.seed ?? randomInt(0, 2 ** 31),
      batch_count: n,
      batch_size: 1,
      model: req.model ?? cfg.model,
    };
    let res: Response;
    try {
      res = await fetch(`${cfg.url}/sdapi/v1/txt2img`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(cfg.timeoutMs),
      });
    } catch (e) {
      throw new EngineError(`Draw Things non raggiungibile: ${(e as Error).message}`, true);
    }
    if (!res.ok) throw new EngineError(`Draw Things ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const json = (await res.json()) as { images?: string[] };
    const images = (json.images ?? []).map((b) => Buffer.from(b.replace(/^data:image\/\w+;base64,/, ""), "base64"));
    if (images.length === 0) throw new EngineError("Draw Things non ha restituito immagini");
    return {
      images,
      mime: "image/png",
      engine: "drawthings",
      model: payload.model,
      costUsd: 0,
      width: req.width,
      height: req.height,
    };
  }
}
