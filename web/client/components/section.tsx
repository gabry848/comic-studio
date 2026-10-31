import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, type ReactNode } from "react";
import { api, get, type OutdatedItem, type StoryView } from "../api";
import { prefillChat } from "../events";
import { SectionLayout } from "./Shell";
import { cx, ErrorNote } from "./ui";

/**
 * Pezzi comuni delle sezioni di una storia, presi dalla sezione Personaggi:
 * immagini in primo piano, pochi gesti visivi, tutto il resto con la chat.
 */

export const busy = (status: string | undefined) => status === "queued" || status === "generating";

/** La storia della sezione; mentre `drawing` è vero ricontrolla anche senza eventi live. */
export function useStory(sid: string, drawing?: (s: StoryView) => boolean) {
  return useQuery({
    queryKey: ["story", sid],
    queryFn: () => get<StoryView>(`/stories/${sid}`),
    refetchInterval: (q) => (q.state.data && drawing?.(q.state.data) ? 5000 : false),
  });
}

/** Sezione che aspetta la storia: "Carico…" o l'errore, senza chat. */
export function SectionLoading({ title, error }: { title: string; error: unknown }) {
  return (
    <SectionLayout title={title} chat={null}>
      {error ? <ErrorNote error={error} /> : <p className="text-sm text-zinc-500">Carico…</p>}
    </SectionLayout>
  );
}

/** Suggerimenti che precompilano la chat; quelli che finiscono con ": " o " " lasciano spazio per continuare. */
export function ChatChips({ items }: { items: string[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((s) => (
        <button key={s} type="button" onClick={() => prefillChat(s)} className="rounded-full bg-zinc-100 px-3 py-1 text-xs text-zinc-600 hover:bg-accent-soft hover:text-accent dark:bg-zinc-800 dark:text-zinc-300">
          {s.replace(/:? $/, "…")}
        </button>
      ))}
    </div>
  );
}

/** Titolo di una parte della sezione, con un suggerimento in grigio. */
export function SectionHeading({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline gap-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      {hint && <span className="text-xs text-zinc-400">{hint}</span>}
      {children && <div className="ml-auto flex items-center gap-2">{children}</div>}
    </div>
  );
}

/** Punto di domanda accanto a un titolo: la spiegazione appare al passaggio del mouse (o al focus da tastiera). */
export function HelpTip({ children }: { children: ReactNode }) {
  const id = useId();
  return (
    <span className="group relative inline-flex">
      <button
        type="button"
        aria-describedby={id}
        aria-label="Spiegazione"
        className="flex size-5 items-center justify-center rounded-full bg-zinc-100 text-xs font-semibold text-zinc-500 hover:bg-accent-soft hover:text-accent dark:bg-zinc-800 dark:text-zinc-400"
      >
        ?
      </button>
      <span
        id={id}
        role="tooltip"
        className="pointer-events-none invisible absolute top-full left-1/2 z-20 mt-2 w-72 -translate-x-1/2 rounded-xl bg-zinc-900 px-3 py-2 text-sm leading-relaxed font-normal tracking-normal text-white opacity-0 shadow-lg transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100 dark:bg-zinc-100 dark:text-zinc-900"
      >
        {children}
      </span>
    </span>
  );
}

/** Testo che manca: un invito a chiederlo alla chat. */
export function AskChat({ prompt, children }: { prompt: string; children: ReactNode }) {
  return (
    <button type="button" onClick={() => prefillChat(prompt)} className="text-left text-zinc-400 hover:text-accent">
      {children}
    </button>
  );
}

/**
 * Il + su un'immagine che manca (va sopra il retino a puntini): scrive nella
 * chat la richiesta per disegnarla, da modificare o inviare così com'è.
 */
export function AskImage({ prompt, label }: { prompt: string; label: string }) {
  return (
    <button type="button" onClick={() => prefillChat(prompt)} className="group flex size-full flex-col items-center justify-center gap-3 p-5 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-white/90 text-3xl leading-none text-zinc-400 shadow-sm ring-1 ring-zinc-200 transition group-hover:text-accent group-hover:ring-2 group-hover:ring-accent dark:bg-zinc-900/90 dark:ring-zinc-700">
        +
      </span>
      <span className="text-sm font-medium text-zinc-500 transition group-hover:text-accent dark:text-zinc-400">{label}</span>
    </button>
  );
}

/** Card tratteggiata che precompila la chat (aggiungi un elemento). */
export function ChatAddCard({ label, prompt, className }: { label: string; prompt: string; className?: string }) {
  return (
    <button
      type="button"
      onClick={() => prefillChat(prompt)}
      className={cx(
        "flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-zinc-300 text-sm text-zinc-500 transition hover:border-accent hover:text-accent dark:border-zinc-700",
        className,
      )}
    >
      <span className="text-3xl leading-none">+</span>
      {label}
    </button>
  );
}

/** Effetto "sto disegnando": velo che respira, riflesso che scorre e pennino che gira. */
export function DrawingEffect({ hasImage, label = "Sto disegnando…" }: { hasImage: boolean; label?: string }) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {!hasImage && (
        <div className="absolute inset-0 bg-[linear-gradient(120deg,var(--color-accent-soft),#e0e7ff,#fef3c7,var(--color-accent-soft))] bg-[length:300%_300%] opacity-80 [animation:drift_4s_ease-in-out_infinite] dark:opacity-20" />
      )}
      <div className="absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/70 to-transparent [animation:shimmer_1.8s_ease-in-out_infinite] dark:via-white/20" />
      <div className="absolute inset-x-0 bottom-3 flex justify-center">
        <span className="flex items-center gap-2 rounded-full bg-white/90 px-3 py-1.5 text-xs font-medium shadow dark:bg-zinc-900/90">
          <svg viewBox="0 0 24 24" className="size-4 animate-spin text-accent [animation-duration:2.4s]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" />
          </svg>
          {label}
        </span>
      </div>
    </div>
  );
}

export const ICON = {
  star: "M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z",
  redraw: "M20 11a8 8 0 00-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0014.3 4.9L20 16M20 20v-4h-4",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  check: "M5 12.5l4.5 4.5L19 7.5",
  download: "M12 4v11M7 10l5 5 5-5M5 20h14",
  camera: "M4 8h3l2-3h6l2 3h3v11H4z",
  chevron: "M6 9l6 6 6-6",
  book: "M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5zM12 6.5v13",
  clock: "M12 3a9 9 0 100 18 9 9 0 000-18zM12 7.5V12l3 2",
};

export function Icon({ d, filled, className = "size-3.5" }: { d: string; filled?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

/** Pulsante tondo sopra un'immagine (azioni rapide). */
export function OverlayButton({ label, onClick, disabled, danger, children }: { label: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cx("flex size-7 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition hover:bg-black/75 disabled:opacity-40", danger && "hover:bg-red-600")}
    >
      {children}
    </button>
  );
}

/** Gruppo di pulsanti sopra l'immagine: visibili al passaggio del mouse, sempre sui touch. */
export function OverlayActions({ children }: { children: ReactNode }) {
  return <div className="absolute top-2 right-2 flex gap-1 transition pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:focus-within:opacity-100">{children}</div>;
}

export function SmallButton({ children, onClick, disabled, title }: { children: ReactNode; onClick: () => void; disabled?: boolean; title?: string }) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className="rounded-md px-2 py-1 text-xs text-zinc-600 ring-1 ring-zinc-200 hover:bg-zinc-50 disabled:opacity-50 dark:text-zinc-300 dark:ring-zinc-700 dark:hover:bg-zinc-800"
    >
      {children}
    </button>
  );
}

/** Azione principale della sezione (arancione), come "Fai una prova" nello Stile grafico. */
export function PrimaryButton({ children, onClick, disabled }: { children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className="rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-white transition hover:brightness-110 disabled:opacity-50">
      {children}
    </button>
  );
}

export function MenuItem({ children, onClick, danger }: { children: ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={cx("block w-full rounded-lg px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800", danger && "text-red-600")}>
      {children}
    </button>
  );
}

/** Pulsante "Elimina" in alto a destra della scheda, rosso e con il cestino. */
export function DeleteButton({ onClick, pending, title }: { onClick: () => void; pending?: boolean; title?: string }) {
  return (
    <button
      type="button"
      disabled={pending}
      title={title}
      onClick={onClick}
      className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm text-red-600 ring-1 ring-red-200 hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:ring-red-900 dark:hover:bg-red-950"
    >
      <Icon d={ICON.trash} className="size-4" />
      {pending ? "Elimino…" : "Elimina"}
    </button>
  );
}

/** Link "← Tutti …" per tornare all'elenco della sezione. */
export const backLinkClass = "rounded-lg px-2 py-1 text-sm text-zinc-500 hover:bg-zinc-100 hover:text-ink dark:hover:bg-zinc-800";

/** Pulsante leggero nell'intestazione (es. "Dalla libreria"). */
export const headerButtonClass = "rounded-lg px-2.5 py-1 text-sm text-zinc-500 hover:bg-zinc-100 hover:text-ink dark:hover:bg-zinc-800";

/** Riquadro bianco con bordo sottile, come le card del guardaroba. */
export const cardClass = "overflow-hidden rounded-2xl bg-white ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800";

/** Avviso arancione chiaro, come "Prima scegli lo stile grafico". */
export function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <section className="mb-8 rounded-2xl bg-accent-soft/60 p-5 dark:bg-orange-950/40">
      <p className="font-medium">{title}</p>
      {children && <div className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{children}</div>}
    </section>
  );
}

/** Perché è da aggiornare, una riga per motivo: è il title delle etichette. */
function outdatedTitle(item: OutdatedItem): string {
  return ["Disegnata prima di queste modifiche:", ...item.reasons.map((r) => `• ${r.text}`), ...(item.first ? [`Prima conviene ridisegnare ${item.first.join(", ")}.`] : [])].join("\n");
}

/** Etichetta ambra sopra un'immagine disegnata prima di modifiche che la riguardano; compact = solo l'icona (vignette piccole). */
export function OutdatedMark({ item, compact }: { item?: OutdatedItem; compact?: boolean }) {
  if (!item) return null;
  return (
    <span
      role="img"
      aria-label={outdatedTitle(item)}
      title={outdatedTitle(item)}
      className={cx(
        "inline-flex items-center gap-1 rounded-full bg-amber-100 font-medium text-amber-800 shadow-sm ring-1 ring-amber-300 dark:bg-amber-950 dark:text-amber-200 dark:ring-amber-800",
        compact ? "size-5 justify-center" : "px-2 py-0.5 text-[11px]",
      )}
    >
      <Icon d={ICON.clock} className="size-3" />
      {!compact && "Da aggiornare"}
    </span>
  );
}

/**
 * Riquadro ambra nella scheda: che cosa è cambiato dopo il disegno. what = "La model sheet", "La bozza"...
 * accept = l'immagine a cui si riferisce: "Va bene così" la tiene com'è.
 */
export function OutdatedNote({ item, what, hint, accept }: { item?: OutdatedItem; what: string; hint: string; accept?: { storyId: string; kind: "character" | "location" | "panel" | "thumb"; id: string } }) {
  const qc = useQueryClient();
  const keep = useMutation({
    mutationFn: () => api("POST", `/stories/${accept!.storyId}/outdated/accept`, { items: [{ kind: accept!.kind, id: accept!.id }] }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["story", accept!.storyId] }),
  });
  if (!item) return null;
  return (
    <section className="rounded-xl bg-amber-50 px-4 py-3 ring-1 ring-amber-200 dark:bg-amber-950/40 dark:ring-amber-900">
      <p className="flex items-center gap-1.5 font-medium text-amber-900 dark:text-amber-200">
        <Icon d={ICON.clock} className="size-4" />
        Da aggiornare
      </p>
      <p className="mt-1 text-zinc-700 dark:text-zinc-300">{what} è stata disegnata prima di queste modifiche:</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-zinc-700 dark:text-zinc-300">
        {item.reasons.map((r) => (
          <li key={r.key}>{r.text}</li>
        ))}
      </ul>
      {item.first && <p className="mt-2 text-zinc-600 dark:text-zinc-400">Prima conviene ridisegnare {item.first.join(", ")}.</p>}
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="flex-1 text-xs text-zinc-500 dark:text-zinc-400">{hint}</p>
        {accept && (
          <SmallButton disabled={keep.isPending} title="Non risulterà più da aggiornare" onClick={() => keep.mutate()}>
            Va bene così
          </SmallButton>
        )}
      </div>
      <ErrorNote error={keep.error} />
    </section>
  );
}
