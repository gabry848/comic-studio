import { loadStory, onBibleSync, onQueueChange, type QueueEvent } from "./core.js";
import type { Lease, WorkAction } from "./work.js";

/**
 * Eventi verso il browser (via SSE): cambi della coda di generazione, storie
 * modificate, flusso delle chat con l'agent e sessioni di lavoro.
 */

export type AppEvent =
  | ({ type: "queue" } & QueueEvent)
  | { type: "story"; storyId: string }
  | { type: "project"; projectId: string }
  | { type: "chat"; chatId: string; event: unknown }
  | { type: "work"; action: WorkAction; lease: Lease };

type Listener = (e: AppEvent) => void;
const listeners = new Set<Listener>();

export function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function publish(e: AppEvent): void {
  for (const fn of listeners) {
    try {
      fn(e);
    } catch {
      // un client disconnesso non deve fermare gli altri
    }
  }
}

onQueueChange((e) => publish({ type: "queue", ...e }));

// la Bibbia del progetto ha allineato delle storie: le pagine aperte si aggiornano
onBibleSync((storyIds) => {
  for (const storyId of storyIds) publish({ type: "story", storyId });
  void loadStory(storyIds[0]!)
    .then((s) => s.projectId && publish({ type: "project", projectId: s.projectId }))
    .catch(() => undefined);
});
