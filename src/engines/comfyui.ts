import { randomInt, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { getConfig } from "../config.js";
import { EngineError, type GenRequest, type GenResult, type ImageEngine } from "./types.js";

/**
 * Motore ComfyUI (Desktop o standalone) via API HTTP locale.
 * I workflow sono file JSON in formato API dentro comfy-workflows/ con
 * segnaposto: {{prompt}} {{width}} {{height}} {{seed}} {{ref1}}..{{ref16}}.
 * Se COMFYUI_EDIT_WORKFLOW è impostato (es. Qwen-Image-Edit) viene usato
 * quando la richiesta ha immagini di riferimento.
 */

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

export function fillPlaceholders(node: Json, values: Record<string, string | number>): Json {
  if (typeof node === "string") {
    const whole = node.match(/^\{\{(\w+)\}\}$/);
    if (whole && whole[1]! in values) return values[whole[1]!]!;
    return node.replace(/\{\{(\w+)\}\}/g, (m, k: string) => (k in values ? String(values[k]) : m));
  }
  if (Array.isArray(node)) return node.map((n) => fillPlaceholders(n, values));
  if (node && typeof node === "object") {
    const out: Record<string, Json> = {};
    for (const [k, v] of Object.entries(node)) out[k] = fillPlaceholders(v, values);
    return out;
  }
  return node;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class ComfyUIEngine implements ImageEngine {
  id = "comfyui" as const;
  concurrency = 1;

  get supportsRefs(): boolean {
    return !!getConfig().comfyui.editWorkflow;
  }

  defaultModel(): string {
    const cfg = getConfig().comfyui;
    return path.basename(cfg.workflow, ".json");
  }

  async health() {
    const { url } = getConfig().comfyui;
    try {
      const res = await fetch(`${url}/system_stats`, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) return { ok: false, detail: `ComfyUI ha risposto ${res.status}` };
      const stats = (await res.json()) as { system?: { comfyui_version?: string } };
      return { ok: true, detail: `ComfyUI ${stats.system?.comfyui_version ?? ""} su ${url}` };
    } catch (e) {
      return { ok: false, detail: `ComfyUI non raggiungibile su ${url}: ${(e as Error).message}. È aperto?` };
    }
  }

  private async loadWorkflow(file: string): Promise<Json> {
    const full = path.isAbsolute(file) ? file : path.join(getConfig().workflowsDir, file);
    return JSON.parse(await fs.readFile(full, "utf8")) as Json;
  }

  private async upload(data: Buffer, name: string): Promise<string> {
    const { url } = getConfig().comfyui;
    const form = new FormData();
    form.append("image", new Blob([new Uint8Array(data)], { type: "image/png" }), name);
    form.append("overwrite", "true");
    const res = await fetch(`${url}/upload/image`, { method: "POST", body: form });
    if (!res.ok) throw new EngineError(`Upload su ComfyUI fallito: ${res.status}`);
    const j = (await res.json()) as { name: string; subfolder?: string };
    return j.subfolder ? `${j.subfolder}/${j.name}` : j.name;
  }

  async generate(req: GenRequest): Promise<GenResult> {
    const cfg = getConfig().comfyui;
    const useEdit = req.refs.length > 0 && !!cfg.editWorkflow;
    const template = await this.loadWorkflow(useEdit ? cfg.editWorkflow : cfg.workflow);
    const images: Buffer[] = [];
    const n = req.n ?? 1;
    for (let i = 0; i < n; i++) {
      const values: Record<string, string | number> = {
        prompt: req.prompt,
        width: req.width,
        height: req.height,
        seed: req.seed !== undefined ? req.seed + i : randomInt(0, 2 ** 31),
      };
      if (useEdit) {
        for (let r = 0; r < req.refs.length; r++) {
          values[`ref${r + 1}`] = await this.upload(req.refs[r]!.data, `cs_${randomUUID()}.png`);
        }
      }
      const workflow = fillPlaceholders(template, values);
      images.push(...(await this.run(workflow, req.signal)));
    }
    return {
      images,
      mime: "image/png",
      engine: "comfyui",
      model: this.defaultModel(),
      costUsd: 0,
      width: req.width,
      height: req.height,
    };
  }

  private async run(workflow: Json, signal?: AbortSignal): Promise<Buffer[]> {
    const { url, timeoutMs } = getConfig().comfyui;
    const clientId = randomUUID();
    let res: Response;
    try {
      res = await fetch(`${url}/prompt`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: workflow, client_id: clientId }),
      });
    } catch (e) {
      throw new EngineError(`ComfyUI non raggiungibile su ${url}: ${(e as Error).message}`, true);
    }
    const body = (await res.json().catch(() => ({}))) as { prompt_id?: string; error?: unknown; node_errors?: unknown };
    if (!res.ok || !body.prompt_id) {
      throw new EngineError(`ComfyUI ha rifiutato il workflow: ${JSON.stringify(body.error ?? body.node_errors ?? body).slice(0, 500)}`);
    }
    const promptId = body.prompt_id;
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      if (signal?.aborted) {
        await fetch(`${url}/interrupt`, { method: "POST" }).catch(() => undefined);
        throw new EngineError("Generazione annullata");
      }
      await sleep(1000);
      const h = await fetch(`${url}/history/${promptId}`).catch(() => undefined);
      if (!h?.ok) continue;
      const hist = (await h.json()) as Record<
        string,
        {
          status?: { status_str?: string; messages?: unknown };
          outputs?: Record<string, { images?: { filename: string; subfolder: string; type: string }[] }>;
        }
      >;
      const entry = hist[promptId];
      if (!entry) continue;
      if (entry.status?.status_str === "error") {
        throw new EngineError(`Errore di esecuzione in ComfyUI: ${JSON.stringify(entry.status.messages).slice(0, 500)}`);
      }
      const files = Object.values(entry.outputs ?? {}).flatMap((o) => o.images ?? []);
      if (files.length === 0) continue;
      const out: Buffer[] = [];
      for (const f of files.filter((f) => f.type === "output")) {
        const q = new URLSearchParams({ filename: f.filename, subfolder: f.subfolder, type: f.type });
        const img = await fetch(`${url}/view?${q}`);
        if (!img.ok) throw new EngineError(`Download immagine da ComfyUI fallito: ${img.status}`);
        out.push(Buffer.from(await img.arrayBuffer()));
      }
      if (out.length > 0) return out;
    }
    throw new EngineError("Timeout in attesa di ComfyUI", true);
  }
}
