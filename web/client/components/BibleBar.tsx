import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { prefillChat } from "../events";
import { api, get } from "../api";
import { askConfirm } from "./ConfirmDialog";
import { useStory } from "./section";
import { StoryImage } from "./StoryImage";
import { cx, ErrorNote } from "./ui";

/**
 * Legame di una sezione con la Bibbia del progetto. In una storia: per gli
 * stili una riga che dice se vengono dal progetto; per tutte le sezioni l'avviso
 * delle storie nate prima della Bibbia. Personaggi e ambienti del progetto si
 * importano dalla card "+" (ProjectAddCard).
 */

type Section = "characters" | "locations" | "style" | "narrative";

interface Item {
  id: string;
  name: string;
  role?: string;
  file?: string;
  used: boolean;
}

export interface StoryBible {
  available: boolean;
  isBible?: boolean;
  bibleId?: string;
  enabled?: boolean;
  characters?: Item[];
  locations?: Item[];
  style?: { inherit: boolean; project?: string };
  narrative?: { inherit: boolean; project: boolean };
}

export interface BibleOverview {
  bibleId: string;
  characters: { id: string; name: string; role: string; usedBy: { id: string; title: string }[] }[];
  locations: { id: string; name: string; usedBy: { id: string; title: string }[] }[];
  style: boolean;
  narrative: boolean;
  unlinked: { id: string; title: string }[];
}

export const BIBLE_SECTIONS: { id: Section; label: string }[] = [
  { id: "characters", label: "Personaggi" },
  { id: "locations", label: "Ambienti" },
  { id: "style", label: "Stile grafico" },
  { id: "narrative", label: "Stile narrativo" },
];

export function useStoryBible(sid: string) {
  return useQuery({ queryKey: ["story", sid, "bible"], queryFn: () => get<StoryBible>(`/stories/${sid}/bible`) });
}

export function useProjectBible(pid: string | undefined) {
  return useQuery({ queryKey: ["project", pid, "bible"], queryFn: () => get<BibleOverview>(`/projects/${pid}/bible`), enabled: Boolean(pid) });
}

const boxClass = "mb-6 rounded-2xl bg-zinc-50 p-4 ring-1 ring-zinc-200 dark:bg-zinc-900/60 dark:ring-zinc-800";
const linkButton = "font-medium text-accent hover:underline disabled:opacity-50";

export function BibleBar({ pid, sid, section }: { pid: string; sid: string; section: Section }) {
  const qc = useQueryClient();
  const bible = useStoryBible(sid);
  const story = useStory(sid);
  const run = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["story", sid] });
      void qc.invalidateQueries({ queryKey: ["project", pid] });
    },
  });
  const b = bible.data;
  const s = story.data?.story;
  if (!b?.available || !s) return null;

  if (b.isBible) return null;

  if (!b.enabled) {
    const attach = async () => {
      const ok = await askConfirm({
        title: "Portare questa storia nella Bibbia del progetto?",
        message:
          "Protagonisti, personaggi principali e ambienti salgono nel progetto e da lì li usano anche le altre storie. Se il progetto ha già un elemento con lo stesso nome, vale quello del progetto. Gli stili della storia non cambiano.",
        confirmLabel: "Porta nel progetto",
      });
      if (ok) run.mutate(() => api("POST", `/stories/${sid}/bible/attach`));
    };
    return (
      <div className={boxClass}>
        <p className="text-sm font-medium">Questa storia è nata prima della Bibbia del progetto</p>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Personaggi, ambienti e stili sono solo suoi. Portali nel progetto per usarli anche negli altri episodi.
        </p>
        <button type="button" disabled={run.isPending} onClick={attach} className={cx("mt-2 text-sm", linkButton)}>
          Porta tutto nel progetto
        </button>
        <ErrorNote error={run.error} />
      </div>
    );
  }

  if (section === "style" || section === "narrative") {
    const what = section;
    const st = what === "style" ? b.style! : b.narrative!;
    const hasProject = what === "style" ? Boolean(b.style?.project) : Boolean(b.narrative?.project);
    const setInherit = async (inherit: boolean) => {
      if (
        inherit &&
        !(await askConfirm({
          title: `Tornare al${what === "style" ? "lo stile grafico" : "lo stile narrativo"} del progetto?`,
          message: "Le modifiche fatte solo per questa storia verranno sostituite da quelle del progetto.",
          confirmLabel: "Torna al progetto",
          danger: true,
        }))
      )
        return;
      run.mutate(() => api("POST", `/stories/${sid}/bible/inherit`, { what, inherit }));
    };
    return (
      <div className="-mt-3 mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
        <span>{st.inherit ? (hasProject ? `Uguale in tutto il progetto` : `Diventa quello del progetto`) : "Solo per questa storia"}</span>
        <button type="button" disabled={run.isPending || !hasProject} onClick={() => setInherit(!st.inherit)} className="text-accent hover:underline disabled:hidden">
          {st.inherit ? "Personalizza per questa storia" : "Torna a quello del progetto"}
        </button>
        <ErrorNote error={run.error} />
      </div>
    );
  }

  // personaggi e ambienti del progetto si importano dalla card "+" (ProjectAddCard)
  return null;
}

/**
 * Pulsante per togliere un personaggio o un ambiente, con parole chiare su
 * cosa succede: nella Bibbia lo elimina dal progetto; in una storia, se viene
 * dal progetto, lo toglie solo dalla storia; se è solo della storia, lo elimina.
 */
export function RemoveCastButton({ sid, kind, id, name, onRemove, pending, error }: { sid: string; kind: "character" | "location"; id: string; name: string; onRemove: () => void; pending?: boolean; error?: unknown }) {
  const b = useStoryBible(sid).data;
  const fromProject = Boolean(b?.available && !b.isBible && (kind === "character" ? b.characters : b.locations)?.some((x) => x.id === id && x.used));
  const isBible = Boolean(b?.isBible);
  const what = kind === "character" ? "personaggio" : "ambiente";
  const q = isBible
    ? {
        title: `Eliminare ${name} dal progetto?`,
        message: `Sparisce dalla Bibbia del progetto e dalle storie che lo usano. Dove è già nelle vignette resta, come ${what} solo di quella storia.`,
        confirmLabel: "Elimina dal progetto",
        danger: true,
        button: "Elimina dal progetto",
      }
    : fromProject
      ? {
          title: `Togliere ${name} da questa storia?`,
          message: `Lo togli solo da questa storia: resta nella Bibbia del progetto e nelle altre storie. Puoi reimportarlo quando vuoi dal +.${kind === "location" ? " Le vignette ambientate qui perdono il riferimento." : ""}`,
          confirmLabel: "Togli dalla storia",
          danger: false,
          button: "Togli dalla storia",
        }
      : {
          title: `Eliminare ${name}?`,
          message: `È solo in questa storia: sparisce dal cast. Le sue immagini restano salvate su disco.${kind === "location" ? " Le vignette ambientate qui perdono il riferimento." : ""}`,
          confirmLabel: "Elimina",
          danger: true,
          button: "Elimina",
        };
  return (
    <button
      type="button"
      disabled={pending}
      title={error ? (error as Error).message : undefined}
      onClick={async () => {
        if (await askConfirm(q)) onRemove();
      }}
      className={cx(
        "flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm ring-1 disabled:opacity-50",
        q.danger
          ? "text-red-600 ring-red-200 hover:bg-red-50 dark:text-red-400 dark:ring-red-900 dark:hover:bg-red-950"
          : "text-zinc-600 ring-zinc-200 hover:bg-zinc-100 dark:text-zinc-300 dark:ring-zinc-700 dark:hover:bg-zinc-800",
      )}
    >
      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {q.danger ? <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /> : <path d="M5 12h14" />}
      </svg>
      {pending ? "Un attimo…" : q.button}
    </button>
  );
}

interface Pickable {
  id: string;
  name: string;
  file?: string;
  hint?: string;
}

/**
 * Card "+" delle sezioni dell'universo della storia. Al passaggio del mouse,
 * se la Bibbia del progetto ha qualcosa che la storia non ha ancora, si divide
 * in due: "Importa dalla Bibbia del progetto" (apre la scelta) e "Aggiungi con
 * l'agent" (precompila la chat: l'agent può importare o creare). Altrimenti
 * resta la card di sempre che precompila la chat.
 */
function SplitAddCard({
  label,
  prompt,
  className,
  importable,
  onOpenImport,
  children,
}: {
  label: string;
  prompt: string;
  className?: string;
  importable: boolean;
  onOpenImport: () => void;
  children?: React.ReactNode;
}) {
  const [split, setSplit] = useState(false);
  const dashed = "rounded-2xl border-2 border-dashed text-sm text-zinc-500 transition";
  const half = "flex flex-1 flex-col items-center justify-center gap-1 px-3 text-center transition hover:bg-accent-soft hover:text-accent dark:hover:bg-orange-950";
  return (
    <>
      {importable && split ? (
        <div onMouseLeave={() => setSplit(false)} className={cx("flex flex-col overflow-hidden border-accent", dashed, className)}>
          <button type="button" onClick={onOpenImport} className={half}>
            <span className="text-2xl leading-none">↓</span>
            <span className="font-medium">Importa dalla Bibbia del progetto</span>
          </button>
          <div className="mx-4 border-t-2 border-dashed border-accent/50" />
          <button type="button" onClick={() => (setSplit(false), prefillChat(prompt))} className={half}>
            <span className="text-2xl leading-none">✦</span>
            <span className="font-medium">Aggiungi con l'agent</span>
          </button>
        </div>
      ) : (
        <button
          type="button"
          onMouseEnter={() => setSplit(true)}
          onClick={() => (importable ? setSplit(true) : prefillChat(prompt))}
          className={cx("flex flex-col items-center justify-center gap-2 border-zinc-300 hover:border-accent hover:text-accent dark:border-zinc-700", dashed, className)}
        >
          <span className="text-3xl leading-none">+</span>
          {label}
        </button>
      )}
      {children}
    </>
  );
}

/** Finestra per scegliere cosa importare dalla Bibbia del progetto. */
function ImportDialog({
  title,
  items,
  multiple,
  bibleId,
  figure,
  confirmLabel,
  pending,
  error,
  onClose,
  onImport,
}: {
  title: string;
  items: Pickable[];
  multiple: boolean;
  bibleId?: string;
  figure?: boolean;
  confirmLabel: (n: number) => string;
  pending: boolean;
  error: unknown;
  onClose: () => void;
  onImport: (ids: string[]) => void;
}) {
  const [picked, setPicked] = useState<string[]>(multiple ? [] : items.map((i) => i.id));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  return (
    <div onClick={onClose} className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
      <div role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} className="flex max-h-[80vh] w-full max-w-md flex-col rounded-2xl bg-white p-5 shadow-2xl ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-700">
        <p className="text-base font-semibold">{title}</p>
        <p className="mt-1 text-sm text-zinc-500">Restano collegati al progetto: una modifica fatta in questa storia vale per tutte.</p>
        <div className="-mx-2 mt-4 min-h-0 flex-1 space-y-1 overflow-y-auto px-2">
          {items.map((it) => {
            const on = picked.includes(it.id);
            return (
              <button
                key={it.id}
                type="button"
                onClick={() => (multiple ? toggle(it.id) : undefined)}
                className={cx("flex w-full items-center gap-3 rounded-xl p-2 text-left ring-1 transition", on ? "bg-accent-soft ring-accent dark:bg-orange-950" : "ring-zinc-200 hover:ring-accent dark:ring-zinc-700")}
              >
                {it.file && bibleId ? (
                  <StoryImage storyId={bibleId} file={it.file} max={160} variant={figure ? "figure" : undefined} alt="" className="size-11 shrink-0 rounded-lg bg-zinc-100 object-cover object-top" />
                ) : (
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-zinc-200 text-sm dark:bg-zinc-700">{it.name.charAt(0)}</span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{it.name}</span>
                  {it.hint && <span className="block truncate text-xs text-zinc-500">{it.hint}</span>}
                </span>
                {multiple && <span className={cx("flex size-5 shrink-0 items-center justify-center rounded-md text-xs ring-1", on ? "bg-accent text-white ring-accent" : "ring-zinc-300 dark:ring-zinc-600")}>{on ? "✓" : ""}</span>}
              </button>
            );
          })}
        </div>
        <ErrorNote error={error} />
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg px-3.5 py-2 text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800">
            Annulla
          </button>
          <button
            type="button"
            disabled={!picked.length || pending}
            onClick={() => onImport(picked)}
            className="rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-white transition hover:brightness-110 disabled:opacity-50"
          >
            {pending ? "Importo…" : confirmLabel(picked.length)}
          </button>
        </div>
      </div>
    </div>
  );
}

const ROLE_LABEL: Record<string, string> = { protagonist: "protagonista", main: "principale", secondary: "secondario", extra: "comparsa" };

/** "+" di Personaggi e Ambienti: importa dalla Bibbia (anche più di uno) o aggiungi con l'agent. */
export function ProjectAddCard({ sid, kind, label, prompt, className }: { sid: string; kind: "character" | "location"; label: string; prompt: string; className?: string }) {
  const qc = useQueryClient();
  const bible = useStoryBible(sid).data;
  const [open, setOpen] = useState(false);
  const run = useMutation({
    mutationFn: async (ids: string[]) => {
      for (const id of ids) await api("POST", `/stories/${sid}/bible/use`, { kind, id, on: true });
    },
    onSuccess: () => setOpen(false),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["story", sid] }),
  });
  const available = bible?.available && !bible.isBible ? ((kind === "character" ? bible.characters : bible.locations) ?? []).filter((x) => !x.used) : [];
  return (
    <SplitAddCard label={label} prompt={prompt} className={className} importable={available.length > 0} onOpenImport={() => setOpen(true)}>
      {open && (
        <ImportDialog
          title={kind === "character" ? "Importa personaggi dalla Bibbia del progetto" : "Importa ambienti dalla Bibbia del progetto"}
          items={available.map((x) => ({ id: x.id, name: x.name, file: x.file, hint: x.role ? ROLE_LABEL[x.role] : undefined }))}
          multiple
          bibleId={bible?.bibleId}
          figure={kind === "character"}
          confirmLabel={(n) => (n ? `Importa ${n}` : "Importa")}
          pending={run.isPending}
          error={run.error}
          onClose={() => setOpen(false)}
          onImport={(ids) => run.mutate(ids)}
        />
      )}
    </SplitAddCard>
  );
}

/**
 * "+" di Stile grafico e Stile narrativo: se la storia ha uno stile suo (o
 * nessuno) e il progetto ne ha uno, si può importare quello del progetto.
 */
export function StyleAddCard({ sid, what, label, prompt, className }: { sid: string; what: "style" | "narrative"; label: string; prompt: string; className?: string }) {
  const qc = useQueryClient();
  const bible = useStoryBible(sid).data;
  const [open, setOpen] = useState(false);
  const run = useMutation({
    mutationFn: () => api("POST", `/stories/${sid}/bible/inherit`, { what, inherit: true }),
    onSuccess: () => setOpen(false),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["story", sid] }),
  });
  const st = bible?.available && !bible.isBible ? (what === "style" ? bible.style : bible.narrative) : undefined;
  const projectName = what === "style" ? bible?.style?.project : bible?.narrative?.project ? "Stile narrativo del progetto" : undefined;
  const importable = Boolean(st && !st.inherit && projectName);
  return (
    <SplitAddCard label={label} prompt={prompt} className={className} importable={importable} onOpenImport={() => setOpen(true)}>
      {open && projectName && (
        <ImportDialog
          title={what === "style" ? "Usa lo stile grafico del progetto" : "Usa lo stile narrativo del progetto"}
          items={[{ id: what, name: projectName, hint: "Sostituisce quello personalizzato di questa storia" }]}
          multiple={false}
          confirmLabel={() => "Usa quello del progetto"}
          pending={run.isPending}
          error={run.error}
          onClose={() => setOpen(false)}
          onImport={() => run.mutate()}
        />
      )}
    </SplitAddCard>
  );
}
