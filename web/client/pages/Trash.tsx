import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { api, get } from "../api";
import { SectionLayout } from "../components/Shell";
import { cardClass, Icon, ICON, Notice, SmallButton } from "../components/section";
import { cx, ErrorNote } from "../components/ui";

/**
 * Cestino: storie e progetti eliminati. Niente è cancellato davvero: le cartelle
 * stanno in trash/ dentro i dati della web app e si rimettono al loro posto da qui.
 */

interface TrashEntry {
  id: string;
  kind: "story" | "project";
  itemId: string;
  name: string;
  deletedAt: string;
  projectId?: string;
  storyIds: string[];
}

export function TrashPage() {
  const qc = useQueryClient();
  const trash = useQuery({ queryKey: ["trash"], queryFn: () => get<TrashEntry[]>("/trash") });
  const restore = useMutation({
    mutationFn: (id: string) => api<TrashEntry>("POST", `/trash/${id}/restore`, {}),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["trash"] });
      void qc.invalidateQueries({ queryKey: ["projects"] });
      void qc.invalidateQueries({ queryKey: ["project"] });
    },
  });
  const entries = trash.data ?? [];

  return (
    <SectionLayout title="Cestino" chat={null}>
      <p className="mb-6 max-w-2xl text-sm text-zinc-500">
        Le storie e i progetti eliminati restano qui con tutte le loro immagini. Ripristinali quando vuoi: tornano dove erano.
      </p>
      <ErrorNote error={trash.error ?? restore.error} />
      {trash.data && entries.length === 0 && <Notice title="Il cestino è vuoto" />}
      {entries.length > 0 && (
        <ul className={cx(cardClass, "divide-y divide-zinc-100 dark:divide-zinc-800")}>
          {entries.map((e) => (
            <li key={e.id} className="flex items-center gap-3 px-5 py-3 text-sm">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 dark:bg-zinc-800">
                <Icon d={ICON.trash} className="size-4" />
              </span>
              <div className="mr-auto min-w-0">
                <p className="truncate font-medium">{e.name}</p>
                <p className="text-xs text-zinc-500">
                  {e.kind === "project" ? `Progetto · ${e.storyIds.length} ${e.storyIds.length === 1 ? "storia" : "storie"}` : "Storia"} · eliminato il{" "}
                  {new Date(e.deletedAt).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })}
                </p>
              </div>
              {restore.isSuccess && restore.variables === e.id ? null : (
                <SmallButton disabled={restore.isPending} onClick={() => restore.mutate(e.id)}>
                  {restore.isPending && restore.variables === e.id ? "Ripristino…" : "Ripristina"}
                </SmallButton>
              )}
            </li>
          ))}
        </ul>
      )}
      {restore.data && (
        <p className="mt-4 text-sm">
          Ripristinato «{restore.data.name}».{" "}
          <Link
            to={restore.data.kind === "project" ? `/p/${restore.data.itemId}` : `/p/${restore.data.projectId}/s/${restore.data.itemId}/overview`}
            className="text-accent hover:underline"
          >
            Aprilo
          </Link>
        </p>
      )}
    </SectionLayout>
  );
}
