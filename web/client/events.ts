import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

/**
 * Un solo EventSource per tutta l'app: gli eventi di coda e di storia
 * invalidano le query di React Query, quelli di chat vanno a chi è iscritto.
 */

type ChatListener = (event: { kind: string; [k: string]: unknown }) => void;
const chatListeners = new Map<string, Set<ChatListener>>();

export function onChatEvent(chatId: string, fn: ChatListener): () => void {
  const set = chatListeners.get(chatId) ?? new Set();
  set.add(fn);
  chatListeners.set(chatId, set);
  return () => set.delete(fn);
}

/** Sessioni di lavoro degli agent (aperte, allargate, chiuse, revocate, scadute). */
export type WorkEvent = { action: string; lease: { id: string; kind: string; agent: string; intent: string; labels: string[]; summary?: string } };
const workListeners = new Set<(e: WorkEvent) => void>();

export function onWorkEvent(fn: (e: WorkEvent) => void): () => void {
  workListeners.add(fn);
  return () => workListeners.delete(fn);
}

/**
 * Tiene aperto il flusso SSE. EventSource non si ricollega da solo se il server
 * risponde con un errore (per esempio mentre si riavvia): qui lo si riapre con
 * attese crescenti e, a ogni riconnessione, si ricaricano i dati per recuperare
 * gli eventi persi.
 */
export function useLiveEvents(): void {
  const qc = useQueryClient();
  useEffect(() => {
    let es: EventSource | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    let connectedOnce = false;
    let stopped = false;
    // il server manda un ping ogni 25 s: se tace molto di più la connessione è
    // morta senza errore (sonno del Mac, proxy) e la si riapre
    let lastSeen = Date.now();

    // durante le raffiche (l'agent approva molte vignette di fila) ogni evento
    // annullerebbe il caricamento precedente e la pagina resterebbe ferma fino
    // alla fine: si ricarica al massimo ogni 400 ms, sempre anche dopo l'ultimo evento
    const pending = new Map<string, ReturnType<typeof setTimeout>>();
    const refreshStory = (storyId: string) => {
      if (pending.has(storyId)) return;
      pending.set(
        storyId,
        setTimeout(() => {
          pending.delete(storyId);
          void qc.invalidateQueries({ queryKey: ["story", storyId] });
        }, 400),
      );
    };

    const story = (e: MessageEvent) => {
      const data = JSON.parse(e.data) as { storyId?: string; kind?: string };
      if (data.storyId) refreshStory(data.storyId);
      // la copertina della storia compare anche tra le storie del progetto e nell'elenco dei progetti
      if (data.kind === "cover") {
        void qc.invalidateQueries({ queryKey: ["project"] });
        void qc.invalidateQueries({ queryKey: ["projects"] });
      }
    };

    const connect = () => {
      lastSeen = Date.now();
      es = new EventSource("/api/events");
      for (const type of ["hello", "ping", "queue", "story", "project", "chat", "work"]) es.addEventListener(type, () => (lastSeen = Date.now()));
      es.addEventListener("work", (e) => {
        void qc.invalidateQueries({ queryKey: ["work"] });
        const data = JSON.parse((e as MessageEvent).data) as WorkEvent;
        for (const fn of workListeners) fn(data);
      });
      es.addEventListener("hello", () => {
        attempts = 0;
        if (connectedOnce) void qc.invalidateQueries();
        connectedOnce = true;
      });
      es.addEventListener("queue", story);
      es.addEventListener("story", story);
      es.addEventListener("project", (e) => {
        const { projectId } = JSON.parse((e as MessageEvent).data) as { projectId: string };
        void qc.invalidateQueries({ queryKey: ["project", projectId] });
        void qc.invalidateQueries({ queryKey: ["projects"] });
      });
      es.addEventListener("chat", (e) => {
        const { chatId, event } = JSON.parse((e as MessageEvent).data) as { chatId: string; event: { kind: string } };
        for (const fn of chatListeners.get(chatId) ?? []) fn(event);
      });
      es.onerror = () => {
        if (stopped || es?.readyState !== EventSource.CLOSED) return;
        es.close();
        retry = setTimeout(connect, Math.min(10_000, 1000 * 2 ** attempts++));
      };
    };

    connect();
    const watchdog = setInterval(() => {
      if (stopped || es?.readyState === EventSource.CLOSED || Date.now() - lastSeen < 60_000) return;
      es?.close();
      connect();
    }, 10_000);
    return () => {
      stopped = true;
      clearInterval(watchdog);
      clearTimeout(retry);
      for (const t of pending.values()) clearTimeout(t);
      es?.close();
    };
  }, [qc]);
}

/** Mette un testo nell'input della chat aperta (es. "Aggiungi un personaggio: "). */
export function prefillChat(text: string): void {
  window.dispatchEvent(new CustomEvent("chat:prefill", { detail: text }));
}

/** Manda subito un messaggio alla chat aperta, come se l'utente l'avesse scritto e inviato. */
export function sendToChat(text: string): void {
  window.dispatchEvent(new CustomEvent("chat:send", { detail: text }));
}

/** Allega immagini alla chat aperta (trascinate o incollate nella sezione). */
export function attachToChat(files: File[]): void {
  const images = files.filter((f) => f.type.startsWith("image/"));
  if (images.length) window.dispatchEvent(new CustomEvent("chat:attach", { detail: images }));
}
