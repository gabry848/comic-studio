import { useEffect, useState, type ReactNode } from "react";
import { StoryImage } from "./StoryImage";
import { cx, ErrorNote } from "./ui";

export interface Pickable {
  id: string;
  name: string;
  file?: string;
  hint?: string;
  /** al posto dell'immagine (es. il disegno di un preset di stile) */
  art?: ReactNode;
}

/**
 * Finestra per scegliere cosa importare (dalla Bibbia del progetto o dalla
 * libreria): le stesse card delle sezioni (immagine grande, nome, ruolo), bordo
 * arancione e spunta su quelle scelte. Senza `multiple` se ne sceglie una sola
 * (già scelta se è l'unica). Esc o clic fuori la chiudono.
 */
export function ImportDialog({
  title,
  subtitle,
  items,
  multiple,
  bibleId,
  aspect,
  figure,
  loading,
  empty,
  confirmLabel,
  pending,
  error,
  onClose,
  onImport,
}: {
  title: string;
  subtitle: string;
  items: Pickable[];
  multiple: boolean;
  bibleId?: string;
  aspect: string;
  figure?: boolean;
  loading?: boolean;
  /** cosa dire quando non c'è niente da importare */
  empty?: ReactNode;
  confirmLabel: (n: number) => string;
  pending: boolean;
  error: unknown;
  onClose: () => void;
  onImport: (ids: string[]) => void;
}) {
  const [chosen, setPicked] = useState<string[]>([]);
  // gli elementi possono arrivare dopo l'apertura (libreria): l'unico di una scelta singola è già scelto
  const picked = !multiple && items.length === 1 ? [items[0].id] : chosen;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const toggle = (id: string) => setPicked((p) => (multiple ? (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]) : [id]));
  const all = picked.length === items.length;
  return (
    <div onClick={onClose} className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-title"
        onClick={(e) => e.stopPropagation()}
        className={cx(
          "flex max-h-[85vh] w-full flex-col overflow-hidden rounded-2xl bg-paper shadow-2xl ring-1 ring-zinc-200 dark:bg-zinc-950 dark:ring-zinc-800",
          items.length > 2 ? "max-w-3xl" : "max-w-lg",
        )}
      >
        <div className="flex items-start gap-3 px-6 pt-5 pb-4">
          <div className="min-w-0 flex-1">
            <p id="import-title" className="text-2xl font-semibold tracking-tight">
              {title}
            </p>
            <p className="mt-1 text-sm text-zinc-500">{subtitle}</p>
          </div>
          {multiple && items.length > 1 && (
            <button type="button" onClick={() => setPicked(all ? [] : items.map((i) => i.id))} className="mt-1 shrink-0 rounded-lg px-2.5 py-1 text-sm text-zinc-500 hover:bg-zinc-100 hover:text-ink dark:hover:bg-zinc-800 dark:hover:text-zinc-100">
              {all ? "Nessuno" : "Tutti"}
            </button>
          )}
        </div>

        {loading ? (
          <p className="px-6 pb-6 text-sm text-zinc-500">Carico…</p>
        ) : items.length === 0 ? (
          <p className="px-6 pb-6 text-sm text-zinc-500">{empty ?? "Non c'è niente da importare."}</p>
        ) : (
          <div className={cx("grid min-h-0 flex-1 gap-5 overflow-y-auto px-6 pt-1 pb-6", items.length > 2 ? "grid-cols-2 sm:grid-cols-3 md:grid-cols-4" : "grid-cols-2")}>
            {items.map((it) => {
              const on = picked.includes(it.id);
              return (
                <button key={it.id} type="button" onClick={() => (multiple || items.length > 1) && toggle(it.id)} aria-pressed={on} className="group block text-left">
                  <div
                    className={cx(
                      "relative overflow-hidden rounded-2xl bg-zinc-100 transition dark:bg-zinc-800",
                      aspect,
                      on ? "ring-2 ring-accent" : "ring-1 ring-zinc-200 group-hover:ring-2 group-hover:ring-accent dark:ring-zinc-800",
                    )}
                  >
                    {it.art ? (
                      it.art
                    ) : it.file && bibleId ? (
                      <StoryImage storyId={bibleId} file={it.file} max={500} variant={figure ? "figure" : undefined} alt={it.name} className="size-full object-cover" />
                    ) : (
                      <div className="flex size-full items-center justify-center font-display text-6xl text-zinc-300 dark:text-zinc-600">{it.name.charAt(0)}</div>
                    )}
                    {(multiple || items.length > 1) && (
                      <span
                        className={cx(
                          "absolute top-2 right-2 flex size-6 items-center justify-center rounded-full text-xs font-bold shadow-sm transition",
                          on ? "bg-accent text-white" : "bg-white/90 text-transparent ring-1 ring-zinc-300 dark:bg-zinc-900/90 dark:ring-zinc-600",
                        )}
                      >
                        ✓
                      </span>
                    )}
                  </div>
                  <p className="mt-2 truncate font-medium">{it.name}</p>
                  {it.hint && <p className="truncate text-xs text-zinc-500">{it.hint}</p>}
                </button>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-zinc-200 px-6 py-3 dark:border-zinc-800">
          <div className="mr-auto min-w-0">
            <ErrorNote error={error} />
          </div>
          <button type="button" onClick={onClose} className="rounded-lg px-3.5 py-2 text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800">
            {items.length || loading ? "Annulla" : "Chiudi"}
          </button>
          {(items.length > 0 || loading) && (
            <button
              type="button"
              disabled={!picked.length || pending}
              onClick={() => onImport(picked)}
              className="rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-white transition hover:brightness-110 disabled:opacity-50"
            >
              {pending ? "Importo…" : confirmLabel(picked.length)}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
