import { Hono } from "hono";
import { defaultImageModel, EngineEnum, estimateImageCostUsd, getConfig, imageCostHistory, imagePrice, isPaidEngine, QualityEnum, z, type EngineId, type Quality } from "../core.js";
import { body } from "../http.js";
import { models } from "../agent/models.js";
import { listProviders, ProviderIdEnum, setProviderKey, testProvider } from "../providers.js";
import { getSettings, saveSettings } from "../settings.js";
import { spendingReport } from "../usage.js";

/** Impostazioni: valori salvati, chiavi dei provider, modelli e stime delle immagini, spesa. */

export const settings = new Hono();

settings.get("/settings", async (c) => c.json(await getSettings()));
settings.put("/settings", async (c) => c.json(await saveSettings(await c.req.json())));

// --- provider e chiavi

settings.get("/providers", async (c) => c.json(await listProviders()));

settings.put("/providers/:id/key", async (c) => {
  const id = ProviderIdEnum.parse(c.req.param("id"));
  const { key } = await body(c, z.object({ key: z.string().trim().min(8, "Chiave troppo corta") }));
  await setProviderKey(id, key);
  return c.json(await listProviders());
});

settings.delete("/providers/:id/key", async (c) => {
  await setProviderKey(ProviderIdEnum.parse(c.req.param("id")), null);
  return c.json(await listProviders());
});

/** Chiamata gratuita al provider per vedere se la chiave funziona. */
settings.post("/providers/:id/test", async (c) => c.json(await testProvider(ProviderIdEnum.parse(c.req.param("id")))));

// --- modelli e costi delle immagini

/** Modelli di immagini per i motori a pagamento; OpenRouter dal catalogo di pi-ai. */
function imageModels(engine: EngineId): { id: string; name: string; refs: boolean }[] {
  if (engine === "openai")
    return [
      { id: "gpt-image-2.5-flare", name: "GPT Image 2.5 Flare", refs: true },
      { id: "gpt-image-2.5-sunburst", name: "GPT Image 2.5 Sunburst", refs: true },
      { id: "gpt-image-2", name: "GPT Image 2", refs: true },
      { id: "gpt-image-1", name: "GPT Image 1", refs: true },
      { id: "gpt-image-1-mini", name: "GPT Image 1 Mini", refs: true },
    ];
  if (engine === "xai")
    return [
      { id: "grok-imagine-image", name: "Grok Imagine", refs: true },
      { id: "grok-imagine-image-2.0", name: "Grok Imagine 2.0", refs: true },
    ];
  if (engine === "openrouter")
    return models
      .getModelsOfType("image", "openrouter")
      .filter((m) => !m.id.startsWith("openrouter/"))
      .map((m) => ({ id: m.id, name: m.name ?? m.id, refs: m.input.includes("image") }));
  return [];
}

/** Gli usi tipici, con le misure e i riferimenti delle stime dei tool dell'agent. */
const USES: { id: string; label: string; width: number; height: number; refs: number; quality?: "thumb" | Quality }[] = [
  { id: "panel", label: "Vignetta", width: 1024, height: 1536, refs: 3 },
  { id: "thumb", label: "Bozza dello storyboard", width: 1024, height: 1536, refs: 0, quality: "thumb" },
  { id: "character", label: "Personaggio (model sheet)", width: 1536, height: 1024, refs: 2 },
  { id: "location", label: "Ambiente", width: 1536, height: 1024, refs: 0 },
  { id: "cover", label: "Copertina", width: 1024, height: 1536, refs: 3 },
  { id: "page", label: "Tavola intera in un colpo", width: 1360, height: 2048, refs: 4, quality: "high" },
];

const EstimateQuery = z.object({
  engine: EngineEnum.optional(),
  model: z.string().optional(),
  quality: QualityEnum.optional(),
  thumbQuality: QualityEnum.optional(),
});

settings.get("/images/models", async (c) => {
  const q = EstimateQuery.parse(c.req.query());
  const engine = q.engine ?? getConfig().engine;
  const quality = q.quality ?? getConfig().defaultQuality;
  return c.json({
    engine,
    default: isPaidEngine(engine) ? defaultImageModel(engine) : undefined,
    models: imageModels(engine).map((m) => ({
      ...m,
      priced: Boolean(imagePrice(engine, m.id)),
      panelUsd: imagePrice(engine, m.id) ? Number(estimateImageCostUsd({ width: 1024, height: 1536, quality, refImages: 3, engine, model: m.id }).toFixed(4)) : undefined,
    })),
  });
});

/** Quanto costa un'immagine per ogni uso con motore, modello e qualità scelti (anche non ancora salvati). */
settings.get("/images/estimate", async (c) => {
  const q = EstimateQuery.parse(c.req.query());
  const cfg = getConfig();
  const engine = q.engine ?? cfg.engine;
  const model = q.model || defaultImageModel(engine);
  const quality = q.quality ?? cfg.defaultQuality;
  const thumbQuality = q.thumbQuality ?? cfg.thumbQuality;
  const paid = isPaidEngine(engine);
  const rows = USES.map((u) => {
    const ql = u.quality === "thumb" ? thumbQuality : (u.quality ?? quality);
    // le tavole intere con OpenAI usano il loro modello
    const m = engine === "openai" && u.id === "page" && !q.model ? cfg.openai.pageModel : model;
    return { id: u.id, label: u.label, quality: ql, usd: Number(estimateImageCostUsd({ width: u.width, height: u.height, quality: ql, refImages: u.refs, engine, model: m }).toFixed(4)) };
  });
  const usd = (id: string) => rows.find((r) => r.id === id)!.usd;
  // un albo tipo: 8 tavole da 5 vignette, ognuna con la sua bozza, 4 personaggi, 3 ambienti e la copertina
  const sample = 40 * (usd("panel") + usd("thumb")) + 4 * usd("character") + 3 * usd("location") + usd("cover");
  return c.json({
    engine,
    model,
    paid,
    priced: !paid || Boolean(imagePrice(engine, model)),
    rows,
    sample: { label: "Albo di 8 tavole: 40 vignette con bozza, 4 personaggi, 3 ambienti, copertina", usd: Number(sample.toFixed(2)) },
    history: paid ? await imageCostHistory(engine, model) : undefined,
  });
});

// --- spesa

settings.get("/spending", async (c) => {
  const q = z.object({ projectId: z.string().optional(), days: z.coerce.number().int().optional() }).parse(c.req.query());
  return c.json(await spendingReport(q));
});
