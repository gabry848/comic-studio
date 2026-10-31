import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { prefillChat } from "../events";
import { api, get } from "../api";
import { askConfirm } from "./ConfirmDialog";
import { useStory } from "./section";
import { StoryImage } from "./StoryImage";
import { PresetArt } from "./StylePresets";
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
  style?: { inherit: boolean; project?: string; file?: string; preset?: string };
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
 * Se è già usato (da una storia, o nelle vignette) resta grigio e disattivato.
 */
export function RemoveCastButton({ sid, kind, id, name, onRemove, pending, error }: { sid: string; kind: "character" | "location"; id: string; name: string; onRemove: () => void; pending?: boolean; error?: unknown }) {
  const b = useStoryBible(sid).data;
  const story = useStory(sid).data?.story;
  const project = useProjectBible(b?.isBible ? story?.projectId : undefined).data;
  // chi lo usa già non si può togliere: le storie (nella Bibbia) o le vignette e le scene (in una storia)
  const usedBy = b?.isBible ? ((kind === "character" ? project?.characters : project?.locations)?.find((x) => x.id === id)?.usedBy ?? []) : [];
  const inPanels = Boolean(
    story &&
      !b?.isBible &&
      (kind === "character"
        ? story.panels.some((p) => p.characters.some((c) => c.characterId === id))
        : story.panels.some((p) => p.locationId === id) || story.scenes.some((sc) => sc.locationId === id)),
  );
  const locked = usedBy.length > 0 || inPanels;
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
  if (locked)
    return (
      <button
        type="button"
        disabled
        title={usedBy.length ? `Non si può togliere: è usato in ${usedBy.map((s) => `«${s.title}»`).join(", ")}` : "Non si può togliere: è già nelle vignette di questa storia"}
        className="flex cursor-not-allowed items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm text-zinc-300 ring-1 ring-zinc-200 dark:text-zinc-600 dark:ring-zinc-800"
      >
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          {q.danger ? <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /> : <path d="M5 12h14" />}
        </svg>
        {q.button}
      </button>
    );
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
  /** al posto dell'immagine (es. il disegno di un preset di stile) */
  art?: React.ReactNode;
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

/**
 * Finestra per scegliere cosa importare dalla Bibbia del progetto: le stesse
 * card delle sezioni (immagine grande, nome, ruolo), bordo arancione e spunta
 * su quelle scelte. Esc o clic fuori la chiudono.
 */
function ImportDialog({
  title,
  subtitle,
  items,
  multiple,
  bibleId,
  aspect,
  figure,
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

        <div className={cx("grid min-h-0 flex-1 gap-5 overflow-y-auto px-6 pt-1 pb-6", items.length > 2 ? "grid-cols-2 sm:grid-cols-3 md:grid-cols-4" : "grid-cols-2")}>
          {items.map((it) => {
            const on = picked.includes(it.id);
            return (
              <button key={it.id} type="button" onClick={() => multiple && toggle(it.id)} aria-pressed={on} className="group block text-left">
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
                  {multiple && (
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

        <div className="flex items-center justify-end gap-2 border-t border-zinc-200 px-6 py-3 dark:border-zinc-800">
          <div className="mr-auto min-w-0">
            <ErrorNote error={error} />
          </div>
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
          title={kind === "character" ? "Personaggi del progetto" : "Ambienti del progetto"}
          subtitle="Scegli quali usare in questa storia. Restano collegati al progetto: una modifica fatta qui vale per tutte le storie."
          items={available.map((x) => ({ id: x.id, name: x.name, file: x.file, hint: x.role ? ROLE_LABEL[x.role] : undefined }))}
          multiple
          bibleId={bible?.bibleId}
          aspect={kind === "character" ? "aspect-[4/5]" : "aspect-[3/2]"}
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
          title={what === "style" ? "Stile grafico del progetto" : "Stile narrativo del progetto"}
          subtitle="Sostituisce quello personalizzato di questa storia, che da qui in poi segue il progetto."
          items={[
            {
              id: what,
              name: projectName,
              hint: what === "style" ? "Stile grafico" : "Voce, tono, ritmo e dialoghi",
              file: what === "style" ? bible?.style?.file : undefined,
              art: what === "style" && !bible?.style?.file ? <PresetArt id={bible?.style?.preset} /> : undefined,
            },
          ]}
          multiple={false}
          bibleId={bible?.bibleId}
          aspect={what === "style" ? "aspect-[4/5]" : "aspect-[4/3]"}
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
