import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { EngineEnum, getConfig, QualityEnum, writeAtomic, z } from "./core.js";

/**
 * Impostazioni della web app (web/data/settings.json). Le opzioni immagine e
 * budget vengono riportate nelle variabili d'ambiente di questo processo, che
 * il core rilegge a ogni chiamata: così valgono per tutti i services.
 */

export const Settings = z.object({
  chat: z
    .object({
      model: z.string().optional().describe("provider/modello di default, es. anthropic/claude-sonnet-5-5"),
      effort: z.string().default("medium"),
    })
    .default({ effort: "medium" }),
  images: z
    .object({
      engine: EngineEnum.optional(),
      quality: QualityEnum.optional(),
      thumbQuality: QualityEnum.optional(),
      lettering: z.enum(["model", "code"]).optional(),
    })
    .default({}),
  budget: z
    .object({
      totalUsd: z.number().positive().optional().describe("Tetto di spesa immagini della web app"),
      autopilotRunUsd: z.number().positive().default(3).describe("Tetto di spesa per una corsa in autonomia"),
    })
    .default({ autopilotRunUsd: 3 }),
});
export type Settings = z.infer<typeof Settings>;

const file = () => path.join(getConfig().dataDir, "settings.json");
let cached: Settings | undefined;

export async function getSettings(): Promise<Settings> {
  if (cached) return cached;
  cached = Settings.parse(existsSync(file()) ? JSON.parse(await fs.readFile(file(), "utf8")) : {});
  applyToEnv(cached);
  return cached;
}

export async function saveSettings(patch: unknown): Promise<Settings> {
  const current = await getSettings();
  const p = Settings.partial().parse(patch);
  const next = Settings.parse({
    chat: { ...current.chat, ...p.chat },
    images: { ...current.images, ...p.images },
    budget: { ...current.budget, ...p.budget },
  });
  await writeAtomic(file(), JSON.stringify(next, null, 2));
  cached = next;
  applyToEnv(next);
  return next;
}

function applyToEnv(s: Settings) {
  const set = (k: string, v: string | number | undefined) => {
    if (v !== undefined) process.env[k] = String(v);
  };
  set("IMAGE_ENGINE", s.images.engine);
  set("COMIC_DEFAULT_QUALITY", s.images.quality);
  set("COMIC_THUMB_QUALITY", s.images.thumbQuality);
  set("COMIC_LETTERING", s.images.lettering);
  set("COMIC_BUDGET_USD", s.budget.totalUsd);
}
