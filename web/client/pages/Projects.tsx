import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import { api, get, type ProjectSummary } from "../api";
import { ComicCover } from "../components/ComicCover";
import { SectionLayout } from "../components/Shell";
import { AddCard, ErrorNote } from "../components/ui";

/** Elenco dei progetti come copertine; il "+" crea un progetto e apre la sua chat. */
export function Projects() {
  const nav = useNavigate();
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => get<ProjectSummary[]>("/projects") });
  const create = useMutation({
    mutationFn: () => api<{ id: string }>("POST", "/projects", { name: "Nuovo progetto" }),
    onSuccess: (p) => nav(`/p/${p.id}`),
  });

  return (
    <SectionLayout title="Progetti" chat={null}>
      <div className="grid grid-cols-2 gap-5 md:grid-cols-3 xl:grid-cols-4">
        {projects.data?.map((p) => (
          <Link key={p.id} to={`/p/${p.id}`} className="group block">
            <ComicCover
              covers={p.covers}
              image={p.image}
              drawing={p.coverStatus === "queued" || p.coverStatus === "generating"}
              title={p.name}
              className="aspect-[4/5] rounded-2xl ring-1 ring-zinc-200 transition group-hover:ring-2 group-hover:ring-accent dark:ring-zinc-800" />
            <p className="mt-2 font-medium">{p.name}</p>
            <p className="text-xs text-zinc-500">
              {p.stories} {p.stories === 1 ? "storia" : "storie"} · {new Date(p.updatedAt).toLocaleDateString("it-IT")}
            </p>
          </Link>
        ))}
        <AddCard label="Nuovo progetto" onClick={() => create.mutate()} disabled={create.isPending} />
      </div>
      <div className="mt-4">
        <ErrorNote error={create.error ?? projects.error} />
      </div>
    </SectionLayout>
  );
}
