import type { EngineId, Quality } from "../config.js";

export interface RefImage {
  /** Etichetta usata nel prompt, es. "Image 1: model sheet of Lia" */
  label: string;
  data: Buffer;
  mime: "image/png" | "image/jpeg" | "image/webp";
}

export type Purpose = "panel" | "thumb" | "character" | "location" | "page" | "cover" | "test";

export interface GenRequest {
  prompt: string;
  width: number;
  height: number;
  quality: Quality;
  refs: RefImage[];
  n?: number;
  /** Modello specifico (altrimenti quello di default del motore) */
  model?: string;
  purpose: Purpose;
  seed?: number;
  meta?: { storyId?: string; target?: string };
  signal?: AbortSignal;
}

export interface GenResult {
  images: Buffer[];
  mime: "image/png" | "image/jpeg" | "image/webp";
  engine: EngineId;
  model: string;
  costUsd: number;
  width: number;
  height: number;
  usage?: unknown;
}

export interface ImageEngine {
  id: EngineId;
  /** Il motore accetta immagini di riferimento (coerenza personaggi)? */
  supportsRefs: boolean;
  /** Generazioni contemporanee consigliate */
  concurrency: number;
  defaultModel(purpose: Purpose): string;
  generate(req: GenRequest): Promise<GenResult>;
  health(): Promise<{ ok: boolean; detail: string }>;
}

export class EngineError extends Error {
  constructor(
    message: string,
    readonly retryable = false,
    readonly status?: number,
  ) {
    super(message);
  }
}
