import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { api, get, libraryImage, type LibraryItem } from "../api";
import { cx, ErrorNote } from "./ui";

const LABEL = {
  character: { title: "Personaggi dalla libreria", empty: "La libreria è vuota: pubblica un personaggio dalla sua pagina (Altro…).", aspect: "aspect-[4/5]" },
  location: { title: "Ambienti dalla libreria", empty: "La libreria è vuota: pubblica un ambiente dalla sua pagina (Altro…).", aspect: "aspect-[3/2]" },
  style: { title: "Stili grafici dalla libreria", empty: "La libreria è vuota: pubblica uno stile dalla sezione Stile grafico (Altro…).", aspect: "aspect-[4/3]" },
};

/** Riquadro per copiare nella storia un personaggio, un ambiente o uno stile della libreria. Esc lo chiude. */
export function LibraryPicker({ kind, storyId, onClose, onUsed }: { kind: "character" | "location" | "style"; storyId: string; onClose: () => void; onUsed: () => void }) {
  const items = useQuery({ queryKey: ["library", kind], queryFn: () => get<LibraryItem[]>(`/library?kind=${kind}`) });
  const use = useMutation({ mutationFn: (tid: string) => api("POST", `/library/${tid}/use`, { storyId }), onSuccess: () => (onUsed(), onClose()) });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const l = LABEL[kind];
  return (
    <div className="mb-6 rounded-2xl bg-white p-4 ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800">
      <p className="mb-3 text-sm font-medium">{l.title}</p>
      {items.data?.length === 0 && <p className="text-sm text-zinc-500">{l.empty}</p>}
      <div className={cx("grid gap-3", kind === "character" ? "grid-cols-3 sm:grid-cols-5" : "grid-cols-2 sm:grid-cols-4")}>
        {items.data?.map((t) => (
          <button key={t.id} type="button" disabled={use.isPending} onClick={() => use.mutate(t.id)} className="text-left">
            {t.cover ? (
              <img src={libraryImage(t.id, t.cover, 300)} alt="" className={cx(l.aspect, "w-full rounded-xl object-cover ring-1 ring-zinc-200 hover:ring-2 hover:ring-accent")} />
            ) : (
              <div className={cx(l.aspect, "rounded-xl bg-zinc-100 dark:bg-zinc-800")} />
            )}
            <p className="mt-1 text-sm">{t.name}</p>
          </button>
        ))}
      </div>
      <ErrorNote error={use.error} />
    </div>
  );
}
