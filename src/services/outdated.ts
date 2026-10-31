import { z } from "zod";
import { estimateImageCostUsd } from "../budget.js";
import { getConfig } from "../config.js";
import { acceptImage, impactOf, OUTDATED_GROUP, outdatedOf, type Outdated, type OutdatedKind } from "../deps.js";
import type { Story } from "../schemas.js";
import { addLog, loadStory, updateStory } from "../store.js";
import { generateDesign } from "./cast.js";
import { queuePanels } from "./production.js";

/**
 * Immagini da aggiornare: riepilogo per l'autore e per l'agente, "va bene
 * così" e ridisegno in ordine (prima model sheet e ambienti, poi le vignette
 * che li usano). Il confronto delle impronte è in deps.ts.
 */

export const OutdatedTarget = z.object({ kind: z.enum(["character", "location", "panel", "thumb"]), id: z.string() });
export type OutdatedTarget = z.infer<typeof OutdatedTarget>;

export interface OutdatedEntry extends OutdatedTarget {
  label: string;
  reasons: string[];
  /** Riferimenti da ridisegnare prima: finché ci sono la vignetta aspetta */
  first?: string[];
  /** Si può ridisegnare ora (non aspetta altro e non è già in coda) */
  ready: boolean;
}

const KINDS = Object.keys(OUTDATED_GROUP) as OutdatedKind[];
const busy = (status: string | undefined) => status === "queued" || status === "generating";
const paid = (engine: string) => engine === "openai" || engine === "xai";

function labelOf(story: Story, kind: OutdatedKind, id: string): string {
  if (kind === "character") return `model sheet di ${story.characters.find((c) => c.id === id)?.name ?? id}`;
  if (kind === "location") return `ambiente «${story.locations.find((l) => l.id === id)?.name ?? id}»`;
  const p = story.panels.find((x) => x.id === id);
  const where = p ? `tavola ${p.page}, vignetta ${p.index}` : id;
  return kind === "thumb" ? `bozza (${where})` : `vignetta (${where})`;
}

function isBusy(story: Story, kind: OutdatedKind, id: string): boolean {
  if (kind === "character") return busy(story.characters.find((c) => c.id === id)?.sheet.status);
  if (kind === "location") return busy(story.locations.find((l) => l.id === id)?.image.status);
  return kind === "panel" && busy(story.panels.find((p) => p.id === id)?.status);
}

export function outdatedEntries(story: Story, outdated: Outdated = outdatedOf(story)): OutdatedEntry[] {
  return KINDS.flatMap((kind) =>
    Object.entries(outdated[OUTDATED_GROUP[kind]]).map(([id, item]) => ({
      kind,
      id,
      label: labelOf(story, kind, id),
      reasons: item.reasons.map((r) => r.text),
      first: item.first,
      ready: !item.first?.length && !isBusy(story, kind, id),
    })),
  );
}

/** Costo stimato per ridisegnare (0 con i motori locali o finti), come le stime dei tool. */
function costOf(entries: OutdatedTarget[]): number {
  const cfg = getConfig();
  if (!paid(cfg.engine)) return 0;
  const one = (kind: OutdatedKind) =>
    kind === "thumb"
      ? estimateImageCostUsd({ width: 1024, height: 1536, quality: cfg.thumbQuality })
      : kind === "panel"
        ? estimateImageCostUsd({ width: 1024, height: 1536, quality: cfg.defaultQuality, refImages: 3 })
        : estimateImageCostUsd({ width: 1536, height: 1024, quality: cfg.defaultQuality, refImages: kind === "character" ? 1 : 0 });
  return entries.reduce((sum, e) => sum + one(e.kind), 0);
}

export function outdatedSummary(story: Story, outdated: Outdated = outdatedOf(story)) {
  const items = outdatedEntries(story, outdated);
  const ready = items.filter((e) => e.ready);
  const counts = Object.fromEntries(KINDS.map((k) => [OUTDATED_GROUP[k], items.filter((e) => e.kind === k).length])) as Record<keyof Outdated, number>;
  return {
    items,
    counts,
    text: outdatedCountsText(counts),
    readyText: outdatedCountsText(Object.fromEntries(KINDS.map((k) => [OUTDATED_GROUP[k], ready.filter((e) => e.kind === k).length])) as Record<keyof Outdated, number>),
    ready: ready.map(({ kind, id }) => ({ kind, id })),
    /** Vignette che aspettano una model sheet o un ambiente da ridisegnare */
    waiting: items.filter((e) => e.first?.length).length,
    readyCostUsd: costOf(ready),
    engine: getConfig().engine,
  };
}
export type OutdatedSummary = ReturnType<typeof outdatedSummary>;

/** "1 model sheet, 3 vignette e 3 bozze" */
export function outdatedCountsText(counts: Record<keyof Outdated, number>): string {
  const parts = [
    counts.characters && `${counts.characters} model sheet`,
    counts.locations && `${counts.locations} ${counts.locations === 1 ? "ambiente" : "ambienti"}`,
    counts.panels && `${counts.panels} ${counts.panels === 1 ? "vignetta" : "vignette"}`,
    counts.thumbs && `${counts.thumbs} ${counts.thumbs === 1 ? "bozza" : "bozze"}`,
  ].filter(Boolean) as string[];
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} e ${parts.at(-1)}` : (parts[0] ?? "");
}

/** Per l'agente: elenco con motivi, una riga per immagine. */
export function outdatedText(story: Story, outdated: Outdated): string {
  return outdatedEntries(story, outdated)
    .map((e) => `- ${e.label} [${e.kind}:${e.id}]: ${e.reasons.join("; ")}${e.first?.length ? ` (prima: ${e.first.join(", ")})` : ""}`)
    .join("\n");
}

/** Cosa farebbe invecchiare una modifica dall'interfaccia, prima di salvarla. */
export async function previewImpact(storyId: string, change: (s: Story) => void) {
  const story = await loadStory(storyId);
  const { counts, text, items } = outdatedSummary(story, impactOf(story, change));
  return { counts, text, items: items.map(({ kind, id, label, reasons }) => ({ kind, id, label, reasons })) };
}

/** "Va bene così": le immagini restano come sono e non risultano più da aggiornare. */
export async function acceptOutdated(storyId: string, targets: OutdatedTarget[] | "all") {
  const accepted: string[] = [];
  await updateStory(storyId, (s) => {
    const list = targets === "all" ? outdatedEntries(s) : targets;
    for (const t of list) if (acceptImage(s, t.kind, t.id)) accepted.push(labelOf(s, t.kind, t.id));
    if (accepted.length) addLog(s, "user", `Tenute così come sono: ${accepted.join(", ")}`);
  });
  return { accepted };
}

/**
 * Ridisegna in ordine ciò che è pronto: model sheet e ambienti (una versione,
 * approvata subito), bozze e vignette che non aspettano altro. Le vignette che
 * usano una model sheet ancora vecchia restano per il giro dopo.
 */
export async function regenerateOutdated(storyId: string, only?: OutdatedTarget[]) {
  const story = await loadStory(storyId);
  const items = outdatedEntries(story).filter((e) => e.ready && (!only || only.some((t) => t.kind === e.kind && t.id === e.id)));
  const ids = (kind: OutdatedKind) => items.filter((e) => e.kind === kind).map((e) => e.id);
  const out = outdatedOf(story);
  // se lo stile non è cambiato la nuova versione parte da quella attuale: stessa persona, cambia solo ciò che dicono le note
  const sameStyle = ids("character").filter((id) => !out.characters[id]?.reasons.some((r) => r.key === "style"));
  const newStyle = ids("character").filter((id) => !sameStyle.includes(id));
  if (sameStyle.length) await generateDesign(storyId, { characterIds: sameStyle, locationIds: [], variants: 1, autoApprove: true, keepIdentity: true });
  if (newStyle.length) await generateDesign(storyId, { characterIds: newStyle, locationIds: [], variants: 1, autoApprove: true });
  if (ids("location").length) await generateDesign(storyId, { characterIds: [], locationIds: ids("location"), variants: 1, autoApprove: true });
  if (ids("thumb").length) await queuePanels(storyId, { kind: "thumb", panelIds: ids("thumb"), onlyMissing: false });
  if (ids("panel").length) await queuePanels(storyId, { kind: "panel", panelIds: ids("panel"), onlyMissing: false });
  const counts = Object.fromEntries(KINDS.map((k) => [OUTDATED_GROUP[k], ids(k).length])) as Record<keyof Outdated, number>;
  return { queued: items.map(({ kind, id }) => ({ kind, id })), counts, text: outdatedCountsText(counts), waiting: outdatedEntries(story).filter((e) => e.first?.length).length, costUsd: costOf(items) };
}
