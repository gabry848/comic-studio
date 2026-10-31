import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { EngineEnum, getConfig, QualityEnum, writeAtomic, z } from "./core.js";

/**
 * Impostazioni della web app (web/data/settings.json). Le opzioni immagine e
 * budget vengono riportate nelle variabili d'ambiente di questo processo, che
 * il core rilegge a ogni chiamata: così valgono per tutti i services.
 * Le chiavi dei provider no: stanno a parte (providers.ts).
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
      /** modello scelto per ciascun motore a pagamento (gli altri usano il loro predefinito) */
      models: z.object({ openai: z.string().optional(), openrouter: z.string().optional(), xai: z.string().optional() }).default({}),
    })
    .default({ models: {} }),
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

/**
 * Unisce la patch alle impostazioni salvate, sezione per sezione: conta solo
 * ciò che la patch contiene (i default dello schema non sovrascrivono niente)
 * e null toglie un valore (es. modello automatico, nessun tetto totale).
 */
export async function saveSettings(patch: unknown): Promise<Settings> {
  const current = await getSettings();
  const p = Patch.parse(patch ?? {});
  const merge = <T extends object>(base: T, over?: Record<string, unknown> | null) =>
    Object.fromEntries(Object.entries({ ...base, ...over }).filter(([, v]) => v !== null && v !== undefined));
  const next = Settings.parse({
    chat: merge(current.chat, p.chat),
    images: { ...merge(current.images, p.images), models: merge(current.images.models, p.images?.models as Record<string, unknown> | undefined) },
    budget: merge(current.budget, p.budget),
  });
  await writeAtomic(file(), JSON.stringify(next, null, 2));
  cached = next;
  applyToEnv(next);
  return next;
}

const Section = z.record(z.string(), z.unknown()).nullish();
const Patch = z.object({ chat: Section, images: Section, budget: Section });

/** Valori dell'ambiente (.env o shell) prima delle impostazioni: tornano quando un'impostazione si toglie. */
const fromEnv = new Map<string, string | undefined>();

function applyToEnv(s: Settings) {
  const set = (k: string, v: string | number | undefined) => {
    if (!fromEnv.has(k)) fromEnv.set(k, process.env[k]);
    const value = v !== undefined ? String(v) : fromEnv.get(k);
    if (value === undefined) delete process.env[k];
    else process.env[k] = value;
  };
  set("IMAGE_ENGINE", s.images.engine);
  set("COMIC_DEFAULT_QUALITY", s.images.quality);
  set("COMIC_THUMB_QUALITY", s.images.thumbQuality);
  set("COMIC_LETTERING", s.images.lettering);
  set("OPENAI_IMAGE_MODEL", s.images.models.openai);
  set("OPENROUTER_IMAGE_MODEL", s.images.models.openrouter);
  set("XAI_IMAGE_MODEL", s.images.models.xai);
  set("COMIC_BUDGET_USD", s.budget.totalUsd);
}
