import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { api, get, type Project, type StorySummary } from "../api";
import { ChatPanel } from "../components/ChatPanel";
import { ComicCover } from "../components/ComicCover";
import { askConfirm } from "../components/ConfirmDialog";
import { Icon, ICON, OverlayActions, OverlayButton } from "../components/section";
import { SectionLayout } from "../components/Shell";
import { AddCard, ErrorNote } from "../components/ui";
import { prefillChat } from "../events";

const PHASE: Record<string, string> = {
  pitching: "soggetti",
  scripting: "sceneggiatura",
  design: "design",
  storyboard: "storyboard",
  production: "produzione",
  lettering: "lettering",
  done: "finita",
};

/** Pagina del progetto: idea, storie come copertine e chat generale (il regista) fluttuante in basso. */
export function ProjectHome() {
  const { pid } = useParams() as { pid: string };
  const qc = useQueryClient();
  const data = useQuery({ queryKey: ["project", pid], queryFn: () => get<{ project: Project; stories: StorySummary[] }>(`/projects/${pid}`) });
  const rename = useMutation({
    mutationFn: (name: string) => api("PATCH", `/projects/${pid}`, { name }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["project", pid] });
      void qc.invalidateQueries({ queryKey: ["projects"] });
    },
  });
  const trashStory = useMutation({
    mutationFn: (sid: string) => api("DELETE", `/stories/${sid}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["project", pid] });
      void qc.invalidateQueries({ queryKey: ["projects"] });
    },
  });
  const chat = <ChatPanel ctx={{ projectId: pid, section: "general" }} variant="float" />;

  if (!data.data)
    return (
      <SectionLayout title="…" chat={null}>
        {data.error ? <ErrorNote error={data.error} /> : <p className="text-sm text-zinc-500">Carico…</p>}
      </SectionLayout>
    );

  const { project, stories } = data.data;
  const suggestions = stories.length
    ? ["A che punto siamo?", "Proponimi 3 soggetti per una nuova storia", "Crea una nuova storia: ", "Disegna la copertina del progetto: "]
    : ["Proponimi 3 soggetti", "Il fumetto parla di "];
  const coverDrawing = project.cover.status === "queued" || project.cover.status === "generating";

  return (
    <SectionLayout title={<ProjectTitle name={project.name} onRename={(n) => rename.mutate(n)} />} chat={chat}>
      <div className="mb-10 flex max-w-4xl items-start gap-5">
        <button
          type="button"
          title={project.image ? "Chiedi una nuova copertina" : "Crea la copertina del progetto"}
          onClick={() => prefillChat("Disegna la copertina del progetto: ")}
          className="group w-24 shrink-0 text-left sm:w-28"
        >
          {project.image || coverDrawing ? (
            <ComicCover
              image={project.image}
              covers={[]}
              title={project.name}
              drawing={coverDrawing}
              className="aspect-[2/3] rounded-lg shadow-sm ring-1 ring-zinc-200 transition group-hover:ring-2 group-hover:ring-accent dark:ring-zinc-800"
            />
          ) : (
            <div className="flex aspect-[2/3] items-center justify-center rounded-lg border-2 border-dashed border-zinc-300 p-2 text-center text-[11px] text-zinc-400 transition group-hover:border-accent group-hover:text-accent dark:border-zinc-700">
              Copertina del progetto
            </div>
          )}
        </button>
        <div className="min-w-0 flex-1 space-y-3">
          {project.brief ? (
            <p className="text-base leading-relaxed">{project.brief}</p>
          ) : (
            <button type="button" onClick={() => prefillChat("Il fumetto parla di ")} className="text-left text-base text-zinc-400 hover:text-accent">
              Raccontami l'idea nella chat qui sotto: penso io a nome, storie e personaggi.
            </button>
          )}
          <div className="flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <button key={s} type="button" onClick={() => prefillChat(s)} className="rounded-full bg-zinc-100 px-3 py-1 text-xs text-zinc-600 hover:bg-accent-soft hover:text-accent dark:bg-zinc-800 dark:text-zinc-300">
                {s.replace(/:? $/, "…")}
              </button>
            ))}
          </div>
          <ErrorNote error={rename.error} />
          {project.cover.status === "failed" && project.cover.error && <p className="text-xs text-red-600">Copertina non riuscita: {project.cover.error}</p>}
        </div>
      </div>

      <div className="mb-3 flex items-baseline gap-3">
        <h2 className="text-lg font-semibold">Storie</h2>
        <span className="text-xs text-zinc-400">ogni storia ha i suoi personaggi, ambienti e stile</span>
      </div>
      <div className="grid grid-cols-2 gap-5 md:grid-cols-3 xl:grid-cols-4">
        {stories.map((s) => (
          <div key={s.id} className="group relative">
          <Link to={`/p/${pid}/s/${s.id}/overview`} className="block">
            <ComicCover
              covers={s.covers}
              drawing={s.coverStatus === "queued" || s.coverStatus === "generating"}
              title={s.title}
              badge={PHASE[s.phase] ?? s.phase}
              className="aspect-[2/3] rounded-2xl ring-1 ring-zinc-200 transition group-hover:ring-2 group-hover:ring-accent dark:ring-zinc-800"
            />
            <p className="mt-2 font-medium">{s.title}</p>
            <p className="text-xs text-zinc-500">
              {s.pages} tavole · {s.panels} vignette
            </p>
          </Link>
          <OverlayActions>
            <OverlayButton
              label="Sposta nel cestino"
              danger
              disabled={trashStory.isPending}
              onClick={() =>
                void askConfirm({
                  title: `Spostare «${s.title}» nel cestino?`,
                  message: "La storia sparisce dal progetto con tutte le sue immagini. Si può ripristinare dal Cestino.",
                  confirmLabel: "Sposta nel cestino",
                  cancelLabel: "No",
                  danger: true,
                }).then((ok) => ok && trashStory.mutate(s.id))
              }
            >
              <Icon d={ICON.trash} />
            </OverlayButton>
          </OverlayActions>
          </div>
        ))}
        <AddCard label={stories.length ? "Nuova storia" : "Crea la prima storia"} onClick={() => prefillChat(stories.length ? "Crea una nuova storia: " : "Crea la prima storia: ")} />
      </div>
      <div className="mt-4">
        <ErrorNote error={trashStory.error} />
      </div>
    </SectionLayout>
  );
}

/** Nome del progetto: un clic per rinominarlo, Invio per salvare, Esc per lasciarlo com'è. */
function ProjectTitle({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const cancelled = useRef(false);

  if (!editing)
    return (
      <button type="button" title="Rinomina" onClick={() => ((cancelled.current = false), setValue(name), setEditing(true))} className="text-left hover:text-accent">
        {name}
      </button>
    );

  const done = () => {
    setEditing(false);
    if (cancelled.current) return;
    const v = value.trim();
    if (v && v !== name) onRename(v);
  };
  return (
    <input
      autoFocus
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={done}
      onKeyDown={(e) => {
        if (e.key === "Enter") done();
        if (e.key === "Escape") ((cancelled.current = true), setEditing(false));
      }}
      className="w-[min(32rem,100%)] border-b-2 border-accent bg-transparent outline-none"
    />
  );
}
