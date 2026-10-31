import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { api, get, type ProjectSummary } from "../api";
import { SectionLayout } from "../components/Shell";
import { cardClass, SectionHeading } from "../components/section";
import { Badge, Button, cx, Empty, ErrorNote, Label } from "../components/ui";

/**
 * Importa dall'MCP: le storie create con il server MCP di Comic Studio (fuori
 * dalla web app) si copiano in un progetto, con immagini e Bibbia.
 */

interface Importable {
  id: string;
  title: string;
  phase: string;
  updatedAt: string;
  panels: number;
  alreadyImported: boolean;
  /** Progetto a cui appartiene, per le storie già importate. */
  projectId?: string;
}

const PHASE: Record<string, string> = {
  pitching: "soggetti",
  scripting: "sceneggiatura",
  design: "design",
  storyboard: "storyboard",
  production: "produzione",
  lettering: "lettering",
  done: "finita",
};

const select =
  "w-full rounded-lg bg-white px-3 py-2 text-sm ring-1 ring-zinc-300 outline-none focus:ring-2 focus:ring-accent dark:bg-zinc-900 dark:ring-zinc-700";

const storyLink = (projectId: string, storyId: string) => `/p/${projectId}/s/${storyId}/characters`;

export function ImportPage() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["import", "mcp"], queryFn: () => get<Importable[]>("/import/mcp") });
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => get<ProjectSummary[]>("/projects") });
  const active = projects.data?.filter((p) => !p.archived) ?? [];
  const [chosen, setChosen] = useState<string>();
  const projectId = chosen ?? active[0]?.id;
  /** Storie importate in questa visita: id → progetto. */
  const [done, setDone] = useState<Record<string, string>>({});

  const createProject = useMutation({
    mutationFn: () => api<{ id: string }>("POST", "/projects", { name: "Storie dall'MCP" }),
    onSuccess: (p) => {
      setChosen(p.id);
      void qc.invalidateQueries({ queryKey: ["projects"] });
    },
  });
  const importer = useMutation({
    mutationFn: ({ ids, to }: { ids: string[]; to: string }) => api<{ imported: string[]; skipped: string[] }>("POST", "/import/mcp", { storyIds: ids, projectId: to }),
    onSuccess: (r, { to }) => {
      setDone((d) => ({ ...d, ...Object.fromEntries(r.imported.map((id) => [id, to])) }));
      void qc.invalidateQueries({ queryKey: ["import", "mcp"] });
      void qc.invalidateQueries({ queryKey: ["projects"] });
      void qc.invalidateQueries({ queryKey: ["project", to] });
    },
  });

  const pending = list.data?.filter((s) => !s.alreadyImported && !done[s.id]) ?? [];
  const target = active.find((p) => p.id === projectId);

  return (
    <SectionLayout title="Importa dall'MCP" chat={null}>
      <p className="mb-8 max-w-2xl text-base leading-relaxed text-zinc-600 dark:text-zinc-400">
        Le storie fatte con Comic Studio da un'altra app (il server MCP) si possono portare qui: vengono copiate in un progetto con tutte le immagini, e l'originale resta dov'è.
      </p>

      <section className={cx(cardClass, "mb-10 max-w-2xl space-y-3 p-5")}>
        <p className="text-xs tracking-wide text-zinc-400 uppercase">Dove importarle</p>
        {projects.error ? (
          <ErrorNote error={projects.error} />
        ) : !projects.data ? (
          <p className="text-sm text-zinc-500">Carico i progetti…</p>
        ) : active.length === 0 ? (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="text-zinc-600 dark:text-zinc-400">Non hai ancora progetti.</span>
            <Button variant="primary" disabled={createProject.isPending} onClick={() => createProject.mutate()}>
              {createProject.isPending ? "Creo…" : "Crea il progetto «Storie dall'MCP»"}
            </Button>
          </div>
        ) : (
          <label className="block">
            <Label hint="le storie importate compaiono tra le sue storie">Progetto</Label>
            <select value={projectId} onChange={(e) => setChosen(e.target.value)} className={select}>
              {active.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.stories} {p.stories === 1 ? "storia" : "storie"}
                </option>
              ))}
            </select>
          </label>
        )}
        <ErrorNote error={createProject.error} />
      </section>

      <section>
        <SectionHeading title="Storie dell'MCP" hint={list.data?.length ? `${list.data.length} trovate` : undefined}>
          {pending.length > 1 && projectId && (
            <Button size="sm" disabled={importer.isPending} onClick={() => importer.mutate({ ids: pending.map((s) => s.id), to: projectId })}>
              Importa tutte ({pending.length})
            </Button>
          )}
        </SectionHeading>
        <div className="mb-3">
          <ErrorNote error={importer.error} />
        </div>

        {list.error ? (
          <ErrorNote error={list.error} />
        ) : !list.data ? (
          <p className="text-sm text-zinc-500">Cerco le storie…</p>
        ) : list.data.length === 0 ? (
          <Empty title="Nessuna storia da importare">
            Nella cartella dei dati del server MCP non c'è nessuna storia. Creane una da un client MCP (per esempio Claude) e torna qui.
          </Empty>
        ) : (
          <ul className={cx(cardClass, "divide-y divide-zinc-100 dark:divide-zinc-800")}>
            {list.data.map((s) => {
              const into = done[s.id] ?? s.projectId;
              const importing = importer.isPending && importer.variables?.ids.includes(s.id);
              return (
                <li key={s.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <div className="mr-auto min-w-0">
                    <p className="truncate font-medium">{s.title}</p>
                    <p className="text-xs text-zinc-500">
                      {PHASE[s.phase] ?? s.phase} · {s.panels} {s.panels === 1 ? "vignetta" : "vignette"} · {new Date(s.updatedAt).toLocaleDateString("it-IT")}
                    </p>
                  </div>
                  {s.alreadyImported || done[s.id] ? (
                    <>
                      <Badge tone="ok">importata</Badge>
                      {into ? (
                        <Link to={storyLink(into, s.id)} className="text-sm font-medium text-accent hover:underline">
                          Apri la storia →
                        </Link>
                      ) : (
                        <span className="text-xs text-zinc-400">già presente nella web app</span>
                      )}
                    </>
                  ) : (
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={!projectId || importer.isPending}
                      title={target ? `Importa in «${target.name}»` : "Scegli prima un progetto"}
                      onClick={() => projectId && importer.mutate({ ids: [s.id], to: projectId })}
                    >
                      {importing ? "Importo…" : "Importa"}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </SectionLayout>
  );
}
