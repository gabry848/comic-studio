import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { api, get } from "../api";
import { askConfirm } from "./ConfirmDialog";
import { useStory } from "./section";
import { StoryImage } from "./StoryImage";
import { cx, ErrorNote } from "./ui";

/**
 * Legame di una sezione con la Bibbia del progetto: in cima a Personaggi,
 * Ambienti, Stile grafico e Stile narrativo. Nella Bibbia spiega che vale per
 * tutte le storie; in una storia mostra cosa viene dal progetto e cosa no.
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

  if (b.isBible) return <ProjectSectionNote pid={pid} section={section} />;

  const bibleLink = (label = "Apri la Bibbia del progetto") => (
    <Link to={`/p/${pid}/s/${b.bibleId}/${section}`} className="text-accent hover:underline">
      {label}
    </Link>
  );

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
    const noun = what === "style" ? "lo stile grafico" : "lo stile narrativo";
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
      <div className={cx(boxClass, "flex flex-wrap items-center gap-x-4 gap-y-1 text-sm")}>
        <span className={cx("rounded-full px-2 py-0.5 text-[11px] font-medium", st.inherit ? "bg-accent-soft text-accent dark:bg-orange-950" : "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300")}>
          {st.inherit ? "Dal progetto" : "Solo questa storia"}
        </span>
        <p className="min-w-0 flex-1 text-zinc-600 dark:text-zinc-400">
          {st.inherit
            ? hasProject
              ? `È ${noun} del progetto: se lo cambi qui, cambia per tutte le storie che lo usano.`
              : `Il progetto non ha ancora ${noun}: quello che scegli qui diventa quello del progetto.`
            : `Questa storia ha ${noun} suo: le modifiche restano qui e non toccano il progetto.`}
        </p>
        {st.inherit ? (
          <button type="button" disabled={run.isPending || !hasProject} onClick={() => setInherit(false)} className={linkButton}>
            Personalizza per questa storia
          </button>
        ) : (
          <button type="button" disabled={run.isPending || !hasProject} onClick={() => setInherit(true)} className={linkButton}>
            Torna a quello del progetto
          </button>
        )}
        {bibleLink()}
        <ErrorNote error={run.error} />
      </div>
    );
  }

  const kind = section === "characters" ? "character" : "location";
  const items = (section === "characters" ? b.characters : b.locations) ?? [];
  const prefix = kind === "character" ? "c:" : "l:";
  const local = s.projectLinks.localOnly
    .filter((k) => k.startsWith(prefix))
    .map((k) => (kind === "character" ? s.characters : s.locations).find((e) => e.id === k.slice(2)))
    .filter((e): e is NonNullable<typeof e> => Boolean(e));
  const toggle = async (it: Item) => {
    if (it.used && !(await askConfirm({ title: `Togliere ${it.name} da questa storia?`, message: "Resta nel progetto e nelle altre storie: puoi rimetterlo quando vuoi.", confirmLabel: "Togli" }))) return;
    run.mutate(() => api("POST", `/stories/${sid}/bible/use`, { kind, id: it.id, on: !it.used }));
  };

  return (
    <div className={boxClass}>
      <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="text-sm font-medium">{kind === "character" ? "Personaggi del progetto" : "Ambienti del progetto"}</p>
        <p className="flex-1 text-xs text-zinc-500">
          {items.length ? "Clicca per usarli in questa storia. Una modifica fatta qui vale per tutto il progetto." : "Il progetto non ne ha ancora: quelli che crei qui salgono nel progetto."}
        </p>
        <span className="text-xs">{bibleLink()}</span>
      </div>
      {items.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {items.map((it) => (
            <button
              key={it.id}
              type="button"
              disabled={run.isPending}
              onClick={() => toggle(it)}
              title={it.used ? "Usato in questa storia: clicca per toglierlo" : "Clicca per usarlo in questa storia"}
              className={cx(
                "flex items-center gap-2 rounded-full py-1 pr-3 pl-1 text-sm ring-1 transition disabled:opacity-60",
                it.used ? "bg-accent-soft font-medium text-accent ring-accent dark:bg-orange-950" : "bg-white text-zinc-600 ring-zinc-200 hover:ring-accent dark:bg-zinc-900 dark:text-zinc-300 dark:ring-zinc-700",
              )}
            >
              {it.file ? (
                <StoryImage storyId={b.bibleId!} file={it.file} max={128} variant={kind === "character" ? "figure" : undefined} alt="" className="size-7 rounded-full bg-zinc-100 object-cover object-top" />
              ) : (
                <span className="flex size-7 items-center justify-center rounded-full bg-zinc-200 text-xs dark:bg-zinc-700">{it.name.charAt(0)}</span>
              )}
              {it.name}
              <span className="text-xs">{it.used ? "✓" : "+"}</span>
            </button>
          ))}
        </div>
      )}
      {local.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-zinc-200 pt-3 text-sm dark:border-zinc-800">
          <span className="text-xs text-zinc-500">Solo in questa storia:</span>
          {local.map((e) => (
            <span key={e.id} className="inline-flex items-center gap-1.5">
              {e.name}
              <button type="button" disabled={run.isPending} onClick={() => run.mutate(() => api("POST", `/stories/${sid}/bible/promote`, { kind, id: e.id }))} className={cx("text-xs", linkButton)}>
                porta nel progetto
              </button>
            </span>
          ))}
        </div>
      )}
      <ErrorNote error={run.error} />
    </div>
  );
}

/** Nella Bibbia: cosa vale per tutte le storie e chi usa cosa. */
function ProjectSectionNote({ pid, section }: { pid: string; section: Section }) {
  const qc = useQueryClient();
  const overview = useProjectBible(pid);
  const imp = useMutation({
    mutationFn: () => api<{ added: string[]; adopted: string[]; conflicts: string[]; styles: string[] }>("POST", `/projects/${pid}/bible/import`),
    onSettled: () => void qc.invalidateQueries(),
  });
  const o = overview.data;
  if (!o) return null;
  const items = section === "characters" ? o.characters : section === "locations" ? o.locations : [];
  const text = {
    characters: "Sono i personaggi di tutto il progetto: ogni storia sceglie quali usare, e una modifica fatta qui arriva in tutte quelle che li usano.",
    locations: "Sono gli ambienti di tutto il progetto: ogni storia sceglie quali usare, e una modifica fatta qui arriva in tutte quelle che li usano.",
    style: "È lo stile grafico di tutto il progetto: ogni storia lo eredita, salvo quelle che lo hanno personalizzato.",
    narrative: "È lo stile narrativo di tutto il progetto: ogni storia parte da qui e può personalizzarlo per il suo episodio.",
  }[section];
  return (
    <div className={boxClass}>
      <p className="text-sm font-medium">Bibbia del progetto</p>
      <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{text}</p>
      {items.length > 0 && (
        <ul className="mt-3 grid gap-x-6 gap-y-1 text-xs text-zinc-500 sm:grid-cols-2">
          {items.map((it) => (
            <li key={it.id}>
              <span className="font-medium text-zinc-700 dark:text-zinc-300">{it.name}</span>
              {" · "}
              {it.usedBy.length ? it.usedBy.map((s) => s.title).join(", ") : "non ancora usato"}
            </li>
          ))}
        </ul>
      )}
      {(section === "characters" || section === "locations") && (
        <div className="mt-3 text-xs text-zinc-500">
          <button type="button" disabled={imp.isPending} onClick={() => imp.mutate()} className={cx("text-sm", linkButton)}>
            {imp.isPending ? "Importo…" : "Importa nel progetto personaggi, ambienti e stili delle storie"}
          </button>
          {imp.data && (
            <p className="mt-1">
              {imp.data.added.length ? `Aggiunti: ${imp.data.added.join(", ")}.` : "Niente di nuovo da importare."}
              {imp.data.styles.length > 0 && ` ${imp.data.styles.join("; ")}.`}
              {imp.data.conflicts.length > 0 && ` Non importati (c'è già un altro personaggio con lo stesso id): ${imp.data.conflicts.join(", ")}.`}
            </p>
          )}
          <ErrorNote error={imp.error} />
        </div>
      )}
      {o.unlinked.length > 0 && (
        <p className="mt-3 text-xs text-zinc-500">
          Storie nate prima della Bibbia, ancora da collegare: {o.unlinked.map((s) => s.title).join(", ")}. Aprile e usa «Porta tutto nel progetto».
        </p>
      )}
    </div>
  );
}
