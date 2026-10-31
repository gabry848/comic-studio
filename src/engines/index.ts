import { getConfig, type EngineId } from "../config.js";
import { ComfyUIEngine } from "./comfyui.js";
import { DrawThingsEngine } from "./drawthings.js";
import { MockEngine } from "./mock.js";
import { OpenAIEngine } from "./openai.js";
import { OpenRouterEngine } from "./openrouter.js";
import type { ImageEngine } from "./types.js";
import { XaiEngine } from "./xai.js";

const instances: Partial<Record<EngineId, ImageEngine>> = {};

export const ENGINE_IDS: EngineId[] = ["openai", "openrouter", "xai", "comfyui", "drawthings", "mock"];

export function getEngine(id?: EngineId): ImageEngine {
  const engineId = id ?? getConfig().engine;
  if (!instances[engineId]) {
    switch (engineId) {
      case "openai":
        instances[engineId] = new OpenAIEngine();
        break;
      case "openrouter":
        instances[engineId] = new OpenRouterEngine();
        break;
      case "xai":
        instances[engineId] = new XaiEngine();
        break;
      case "comfyui":
        instances[engineId] = new ComfyUIEngine();
        break;
      case "drawthings":
        instances[engineId] = new DrawThingsEngine();
        break;
      case "mock":
        instances[engineId] = new MockEngine();
        break;
      default:
        throw new Error(`Motore sconosciuto: ${engineId as string}`);
    }
  }
  return instances[engineId]!;
}

export * from "./types.js";
