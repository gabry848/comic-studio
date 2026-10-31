import type { Outdated, OutdatedItem } from "../../src/deps";
import type { OutdatedSummary, previewImpact } from "../../src/services/outdated";
import type { Character, ImageVersion, Location, NarrativeStyle, Story, Style } from "../../src/schemas";

/** Chiamate al servizio web e tipi condivisi con il core. */

export type { Character, ImageVersion, Location, NarrativeStyle, Outdated, OutdatedItem, OutdatedSummary, Story, Style };

/** Modifica di cui chiedere l'impatto prima di farla (POST /stories/:sid/impact). */
export type ImpactChange =
  | { type: "style-preset"; presetId: string }
  | { type: "approve"; kind: "character" | "location"; id: string; imageId: string }
  | { type: "layout"; page: number; templateId?: string };
export type ImpactPreview = Awaited<ReturnType<typeof previewImpact>>;

export async function api<T = unknown>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${url}`, {
    method,
    headers: body === undefined || body instanceof FormData ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Errore ${res.status}`);
  return data as T;
}

export const get = <T,>(url: string) => api<T>("GET", url);

export type ImageVariant = "figure";

/** variant "figure" = figura frontale 4:5 ritagliata dalla model sheet. */
/**
 * Il server le serve come immutabili: per un file riscritto sul posto (la
 * tavola composta, pages/N/page.png) passa `version`, che cambia l'URL.
 */
export function storyImage(storyId: string, file: string, max = 512, variant?: ImageVariant, version?: string): string {
  return `/api/stories/${storyId}/image?file=${encodeURIComponent(file)}&max=${max}${variant ? `&variant=${variant}` : ""}${version ? `&v=${encodeURIComponent(version)}` : ""}`;
}

export function libraryImage(templateId: string, file: string, max = 512): string {
  return `/api/library/${templateId}/image?file=${encodeURIComponent(file)}&max=${max}`;
}

export interface ProjectSummary {
  id: string;
  name: string;
  brief: string;
  updatedAt: string;
  archived: boolean;
  stories: number;
  covers: Cover[];
  /** Copertina del progetto (URL), se c'è. */
  image?: string;
  coverStatus?: string;
}

/** Copertina di una storia (cover = true) o figura di un personaggio, usata nelle copertine di storie e progetti. */
export interface Cover {
  storyId: string;
  file: string;
  figure: boolean;
  cover?: boolean;
}

export interface Project {
  id: string;
  name: string;
  brief: string;
  storyIds: string[];
  defaults: { chatModel?: string; effort?: string; autonomous?: boolean };
  cover: { status: string; candidates: ImageVersion[]; approvedId?: string; error?: string };
  /** URL della copertina scelta. */
  image?: string;
}

export interface StorySummary {
  id: string;
  title: string;
  phase: Story["phase"];
  updatedAt: string;
  panels: number;
  pages: number;
  covers?: Cover[];
  coverStatus?: string;
}

export interface StoryView {
  story: Story;
  jobs: { queued: number; running: number; failed: number; costUsd: number };
  /** Solo vignette e tavole intere */
  productionJobs: { queued: number; running: number; failed: number; costUsd: number };
  /** Spesa registrata per vignette e tavole di questa storia (resta dopo un riavvio) */
  productionSpentUsd: number;
  /** Spesa registrata di tutta la storia: personaggi, luoghi, copertine, bozze e vignette */
  spentUsd: number;
  /** Immagini in uso disegnate prima di modifiche a stile, personaggi, ambienti o sceneggiatura */
  outdated: Outdated;
  /** Tavole composte con immagini diverse da quelle in uso adesso: da ricomporre */
  stalePages: number[];
  exports?: { file: string; bytes: number; at: string }[];
}

export interface LibraryItem {
  id: string;
  kind: "character" | "location" | "style" | "narrative";
  name: string;
  version: number;
  cover?: string;
}

export interface ModelInfo {
  ref: string;
  id: string;
  name: string;
  reasoning: boolean;
  vision: boolean;
  thinkingLevels: string[];
  /** USD per milione di token */
  cost: { input: number; output: number };
  contextWindow?: number;
}

export interface ModelsResponse {
  providers: { provider: string; configured: boolean; models: ModelInfo[] }[];
  default?: string;
  effort: string;
}

export type ChatSection = "general" | "characters" | "locations" | "style" | "narrative" | "plot" | "storyboard" | "production" | "reader" | "library" | "projects";

export interface ChatMeta {
  id: string;
  title: string;
  projectId?: string;
  storyId?: string;
  section: ChatSection;
  autonomous: boolean;
  model: string;
  effort: string;
  pendingGate?: { type: string; storyId: string; message: string; at: string };
  /** Domanda sì/no a cui l'agent aspetta risposta */
  pendingConfirm?: { id: string; title: string; message: string; confirmLabel: string; at: string };
}

export interface UiToolCall {
  id: string;
  name: string;
  label: string;
  isError?: boolean;
  text?: string;
  role?: string;
  running?: boolean;
}

export interface UiMessage {
  role: "user" | "assistant";
  text: string;
  tools: UiToolCall[];
  at: number;
  error?: string;
  attachments?: string[];
}

export interface ChatView {
  meta: ChatMeta;
  transcript: UiMessage[];
  running: boolean;
}

/** Immagine da mostrare per un asset: approvata, altrimenti l'ultima proposta. */
export function coverOf(asset: { candidates: ImageVersion[]; approvedId?: string }): ImageVersion | undefined {
  return asset.candidates.find((c) => c.id === asset.approvedId) ?? asset.candidates.at(-1);
}

// --- impostazioni (web/server/settings.ts e routes/settings.ts)

export type Engine = "openai" | "openrouter" | "xai" | "comfyui" | "drawthings" | "mock";
export type Quality = "low" | "medium" | "high" | "xhigh" | "max";
export type PaidEngine = "openai" | "openrouter" | "xai";

/** Come GET/PUT /api/settings. */
export interface AppSettings {
  chat: { model?: string; effort: string };
  images: { engine?: Engine; quality?: Quality; thumbQuality?: Quality; lettering?: "model" | "code"; models: Partial<Record<PaidEngine, string>> };
  budget: { totalUsd?: number; autopilotRunUsd: number };
}

export interface StudioStatus {
  dataDir: string;
  engines: { id: Engine; supportsRefs: boolean; default: boolean; ok: boolean; detail?: string }[];
  budget: { limitUsd: number; spentUsd: number; remainingUsd: number; inFlightUsd: number; calls: number };
}

export interface ProviderInfo {
  id: "openai" | "anthropic" | "openrouter" | "xai";
  label: string;
  env: string;
  chat: boolean;
  images: boolean;
  keysUrl: string;
  /** app = salvata dalle Impostazioni, env = dal file .env */
  source: "app" | "env" | "none";
  hint?: string;
  chatReady: boolean;
}

export interface ImageModelsResponse {
  engine: Engine;
  default?: string;
  models: { id: string; name: string; refs: boolean; priced: boolean; panelUsd?: number }[];
}

export interface ImageEstimate {
  engine: Engine;
  model: string;
  paid: boolean;
  priced: boolean;
  rows: { id: string; label: string; quality: Quality; usd: number }[];
  sample: { label: string; usd: number };
  history?: { count: number; avgUsd: number };
}

export interface SpendBucket {
  usd: number;
  images: number;
  chat: number;
  imageCount: number;
  chatCalls: number;
}

export interface SpendingReport {
  projects: { id: string; name: string; deleted: boolean }[];
  days: number;
  totals: { today: SpendBucket; week: SpendBucket; month: SpendBucket; all: SpendBucket; window: SpendBucket; perDay: number };
  daily: { date: string; images: number; chat: number }[];
  byProject: ({ id: string; name: string; deleted: boolean } & SpendBucket)[];
  byModel: { kind: "image" | "chat"; model: string; usd: number; count: number }[];
  firstAt?: string;
}

/** Le impostazioni salvate, per useQuery (stessa chiave in tutta l'app). */
export const settingsQuery = { queryKey: ["settings"], queryFn: () => get<AppSettings>("/settings") };
