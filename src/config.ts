import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Configurazione centralizzata. Legge le variabili da `.env` nella cartella
 * del progetto e, se presente, da quella superiore (es. work_dir/.env).
 * Le variabili già presenti nell'ambiente hanno sempre la precedenza.
 */

function findProjectRoot(): string {
  // Il server può girare da sorgente (tsx/dev) o dalla build (.mcp-use/build):
  // risaliamo finché troviamo package.json con nome comic-studio.
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 8; i++) {
    if (existsSync(path.join(dir, "package.json")) && existsSync(path.join(dir, "assets", "fonts"))) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}

export const PROJECT_ROOT = process.env.COMIC_STUDIO_ROOT ?? findProjectRoot();

let envLoaded = false;
export function loadEnvFiles(): void {
  if (envLoaded) return;
  envLoaded = true;
  const candidates = [
    path.join(PROJECT_ROOT, ".env"),
    path.join(path.dirname(PROJECT_ROOT), ".env"),
  ];
  for (const file of candidates) {
    if (!existsSync(file)) continue;
    try {
      // Node >= 21: non sovrascrive variabili già impostate.
      process.loadEnvFile(file);
    } catch {
      // file non leggibile: ignoriamo
    }
  }
}

loadEnvFiles();

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

export type EngineId = "openai" | "openrouter" | "xai" | "comfyui" | "drawthings" | "mock";

export function getConfig() {
  const dataDir = process.env.COMIC_DATA_DIR
    ? path.resolve(process.env.COMIC_DATA_DIR.replace(/^~(?=$|\/)/, homedir()))
    : path.join(PROJECT_ROOT, "data");
  const engine = (process.env.IMAGE_ENGINE ?? (process.env.OPENAI_API_KEY ? "openai" : "mock")) as EngineId;
  return {
    dataDir,
    storiesDir: path.join(dataDir, "stories"),
    ledgerFile: path.join(dataDir, "ledger.json"),
    fontsDir: path.join(PROJECT_ROOT, "assets", "fonts"),
    workflowsDir: path.join(PROJECT_ROOT, "comfy-workflows"),
    skillsDir: path.join(PROJECT_ROOT, "skills"),
    engine,
    openai: {
      apiKey: process.env.OPENAI_API_KEY ?? "",
      baseUrl: (process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/$/, ""),
      model: process.env.OPENAI_IMAGE_MODEL ?? "gpt-image-2.5-flare",
      pageModel: process.env.OPENAI_PAGE_MODEL ?? "gpt-image-2.5-sunburst",
      concurrency: num("OPENAI_CONCURRENCY", 3),
      timeoutMs: num("OPENAI_TIMEOUT_MS", 240_000),
      moderation: (process.env.OPENAI_MODERATION ?? "auto") as "auto" | "low",
      /** fedeltà ai riferimenti dell'autore nelle model sheet: high | low | off */
      inputFidelity: (process.env.OPENAI_INPUT_FIDELITY ?? "high") as "high" | "low" | "off",
    },
    openrouter: {
      apiKey: process.env.OPENROUTER_API_KEY ?? "",
      baseUrl: (process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1").replace(/\/$/, ""),
      model: process.env.OPENROUTER_IMAGE_MODEL ?? "google/gemini-3.1-flash-image",
      concurrency: num("OPENROUTER_CONCURRENCY", 3),
      timeoutMs: num("OPENROUTER_TIMEOUT_MS", 240_000),
    },
    xai: {
      apiKey: process.env.XAI_API_KEY ?? "",
      baseUrl: (process.env.XAI_BASE_URL ?? "https://api.x.ai/v1").replace(/\/$/, ""),
      model: process.env.XAI_IMAGE_MODEL ?? "grok-imagine-image",
      concurrency: num("XAI_CONCURRENCY", 3),
      timeoutMs: num("XAI_TIMEOUT_MS", 240_000),
    },
    comfyui: {
      url: (process.env.COMFYUI_URL ?? "http://127.0.0.1:8188").replace(/\/$/, ""),
      workflow: process.env.COMFYUI_WORKFLOW ?? "z-image-turbo-t2i.json",
      editWorkflow: process.env.COMFYUI_EDIT_WORKFLOW ?? "",
      timeoutMs: num("COMFYUI_TIMEOUT_MS", 900_000),
    },
    drawthings: {
      url: (process.env.DRAWTHINGS_URL ?? "http://127.0.0.1:7860").replace(/\/$/, ""),
      model: process.env.DRAWTHINGS_MODEL ?? "rayflux_v3.0_aio_q8p.ckpt",
      steps: num("DRAWTHINGS_STEPS", 28),
      timeoutMs: num("DRAWTHINGS_TIMEOUT_MS", 900_000),
    },
    budgetUsd: num("COMIC_BUDGET_USD", 21),
    defaultQuality: (process.env.COMIC_DEFAULT_QUALITY ?? "medium") as Quality,
    thumbQuality: (process.env.COMIC_THUMB_QUALITY ?? "low") as Quality,
    /** chi disegna nuvolette e testi: "model" (dentro l'immagine) o "code" (sovrapposti dopo) */
    lettering: (process.env.COMIC_LETTERING === "code" ? "code" : "model") as "model" | "code",
  };
}

export type Quality = "low" | "medium" | "high" | "xhigh" | "max";
export type Config = ReturnType<typeof getConfig>;
