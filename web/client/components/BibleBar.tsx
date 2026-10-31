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
 * Card "+" di Personaggi e Ambienti. Se il progetto ha elementi che la storia
 * non usa ancora si divide in due: "Importa dal progetto" (elenco da cui
 * sceglierne uno) e "Crea con la chat" (precompila la chat come prima).
 */
export function ProjectAddCard({ sid, kind, label, prompt, className }: { sid: string; kind: "character" | "location"; label: string; prompt: string; className?: string }) {
  const qc = useQueryClient();
  const bible = useStoryBible(sid).data;
  const [mode, setMode] = useState<"idle" | "choose" | "list">("idle");
  const ref = useRef<HTMLDivElement>(null);
  const run = useMutation({
    mutationFn: (id: string) => api("POST", `/stories/${sid}/bible/use`, { kind, id, on: true }),
    onSuccess: () => setMode("idle"),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["story", sid] }),
  });
  const available = bible?.available && !bible.isBible ? ((kind === "character" ? bible.characters : bible.locations) ?? []).filter((x) => !x.used) : [];

  useEffect(() => {
    if (mode === "idle") return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setMode("idle");
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [mode]);

  const dashed = "rounded-2xl border-2 border-dashed border-zinc-300 text-sm text-zinc-500 dark:border-zinc-700";
  const half = "flex flex-1 flex-col items-center justify-center gap-1 px-3 text-center transition hover:bg-accent-soft hover:text-accent dark:hover:bg-orange-950";

  if (mode === "idle" || !available.length) {
    return (
      <button
        type="button"
        onClick={() => (available.length ? setMode("choose") : prefillChat(prompt))}
        className={cx("flex flex-col items-center justify-center gap-2 transition hover:border-accent hover:text-accent", dashed, className)}
      >
        <span className="text-3xl leading-none">+</span>
        {label}
      </button>
    );
  }

  return (
    <div ref={ref} className={cx("flex flex-col overflow-hidden border-accent", dashed, className)}>
      {mode === "choose" ? (
        <>
          <button type="button" onClick={() => setMode("list")} className={half}>
            <span className="text-2xl leading-none">↓</span>
            <span className="font-medium">Importa dal progetto</span>
            <span className="text-xs text-zinc-400">{available.length === 1 ? "1 disponibile" : `${available.length} disponibili`}</span>
          </button>
          <div className="border-t-2 border-dashed border-zinc-300 dark:border-zinc-700" />
          <button type="button" onClick={() => (setMode("idle"), prefillChat(prompt))} className={half}>
            <span className="text-2xl leading-none">✦</span>
            <span className="font-medium">Crea con la chat</span>
          </button>
        </>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center justify-between px-3 py-2 text-xs">
            <span className="font-medium text-ink dark:text-zinc-200">Dal progetto</span>
            <button type="button" onClick={() => setMode("choose")} className="text-zinc-400 hover:text-accent">
              ← indietro
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-1.5">
            {available.map((it) => (
              <button
                key={it.id}
                type="button"
                disabled={run.isPending}
                onClick={() => run.mutate(it.id)}
                className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1.5 text-left text-sm text-zinc-700 hover:bg-accent-soft hover:text-accent disabled:opacity-50 dark:text-zinc-300 dark:hover:bg-orange-950"
              >
                {it.file ? (
                  <StoryImage storyId={bible!.bibleId!} file={it.file} max={128} variant={kind === "character" ? "figure" : undefined} alt="" className="size-8 shrink-0 rounded-full bg-zinc-100 object-cover object-top" />
                ) : (
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-xs dark:bg-zinc-700">{it.name.charAt(0)}</span>
                )}
                <span className="truncate">{it.name}</span>
              </button>
            ))}
          </div>
          <ErrorNote error={run.error} />
        </div>
      )}
    </div>
  );
}
