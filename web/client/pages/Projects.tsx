import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import { api, get, type ProjectSummary } from "../api";
import { ChatPanel } from "../components/ChatPanel";
import { ComicCover } from "../components/ComicCover";
import { askConfirm } from "../components/ConfirmDialog";
import { Icon, ICON, OverlayActions, OverlayButton } from "../components/section";
import { SectionLayout } from "../components/Shell";
import { AddCard, ErrorNote } from "../components/ui";

/**
 * Elenco dei progetti come copertine; il "+" crea un progetto e apre la sua chat.
 * La chat in basso crea progetti dall'idea e tiene in ordine gli altri.
 */
export function Projects() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => get<ProjectSummary[]>("/projects") });
  const trash = useMutation({
    mutationFn: (id: string) => api("DELETE", `/projects/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["projects"] }),
  });
  const askTrash = (p: ProjectSummary) =>
    void askConfirm({
      title: `Spostare il progetto «${p.name}» nel cestino?`,
      message: `${p.stories === 0 ? "Non ha storie." : p.stories === 1 ? "Va nel cestino anche la sua storia." : `Vanno nel cestino anche le sue ${p.stories} storie.`} Si può ripristinare tutto dal Cestino.`,
      confirmLabel: "Sposta nel cestino",
      cancelLabel: "No",
      danger: true,
    }).then((ok) => ok && trash.mutate(p.id));
  const create = useMutation({
    mutationFn: () => api<{ id: string }>("POST", "/projects", { name: "Nuovo progetto" }),
    onSuccess: (p) => nav(`/p/${p.id}`),
  });

  return (
    <SectionLayout
      title="Progetti"
      chat={
        <ChatPanel
          ctx={{ projectId: "", section: "projects" }}
          variant="float"
          suggestions={["Nuovo progetto: ", "A che punto sono i miei progetti?", "Rinomina il progetto ", "Cosa c'è nel cestino?"]}
        />
      }
    >
      <div className="grid grid-cols-2 gap-5 md:grid-cols-3 xl:grid-cols-4">
        {projects.data?.map((p) => (
          <div key={p.id} className="group relative">
          <Link to={`/p/${p.id}`} className="block">
            <ComicCover
              covers={p.covers}
              image={p.image}
              drawing={p.coverStatus === "queued" || p.coverStatus === "generating"}
              title={p.name}
              className="aspect-[2/3] rounded-2xl ring-1 ring-zinc-200 transition group-hover:ring-2 group-hover:ring-accent dark:ring-zinc-800" />
            <p className="mt-2 font-medium">{p.name}</p>
            <p className="text-xs text-zinc-500">
              {p.stories} {p.stories === 1 ? "storia" : "storie"} · {new Date(p.updatedAt).toLocaleDateString("it-IT")}
            </p>
          </Link>
          <OverlayActions>
            <OverlayButton label="Sposta nel cestino" danger disabled={trash.isPending} onClick={() => askTrash(p)}>
              <Icon d={ICON.trash} />
            </OverlayButton>
          </OverlayActions>
          </div>
        ))}
        <AddCard label="Nuovo progetto" onClick={() => create.mutate()} disabled={create.isPending} />
      </div>
      <div className="mt-4">
        <ErrorNote error={create.error ?? trash.error ?? projects.error} />
      </div>
    </SectionLayout>
  );
}
