import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { useStoryBible } from "./BibleBar";
import { askConfirm } from "./ConfirmDialog";
import { cx, ErrorNote } from "./ui";

const LABEL = { style: "stile grafico", narrative: "stile narrativo" };

/**
 * Visibilità di uno stile, piccola, in alto accanto alle azioni della sezione:
 * "Progetto" (lo stesso in tutte le storie) o "Solo storia". Il tooltip spiega
 * cosa succede. Non c'è nella Bibbia né nelle storie fuori dal progetto.
 */
export function ScopeSwitch({ pid, sid, what }: { pid: string; sid: string; what: "style" | "narrative" }) {
  const qc = useQueryClient();
  const b = useStoryBible(sid).data;
  const run = useMutation({
    mutationFn: (inherit: boolean) => api("POST", `/stories/${sid}/bible/inherit`, { what, inherit }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["story", sid] });
      void qc.invalidateQueries({ queryKey: ["project", pid] });
    },
  });
  const st = b?.available && !b.isBible && b.enabled ? b[what] : undefined;
  if (!st) return null;
  const inherit = st.inherit;
  const project = Boolean(st.project);
  const choose = async (next: boolean) => {
    if (next === inherit || run.isPending) return;
    if (next && !(await askConfirm({ title: `Usare lo ${LABEL[what]} del progetto?`, message: "Le modifiche fatte solo per questa storia verranno sostituite da quelle del progetto.", confirmLabel: "Usa quello del progetto", danger: true }))) return;
    run.mutate(next);
  };
  const option = (on: boolean) =>
    cx("rounded-md px-2 py-0.5 transition disabled:cursor-not-allowed disabled:opacity-40", on ? "bg-white font-medium text-ink shadow-sm dark:bg-zinc-700 dark:text-zinc-100" : "hover:text-ink dark:hover:text-zinc-200");
  return (
    <div className="flex items-center gap-1.5 text-xs text-zinc-500">
      <div className="inline-flex rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-800" role="radiogroup" aria-label={`Visibilità dello ${LABEL[what]}`}>
        <button
          type="button"
          role="radio"
          aria-checked={inherit}
          disabled={!inherit && !project}
          title={inherit && !project ? "Diventa lo stile del progetto: lo useranno anche le altre storie" : "Lo stesso stile in tutte le storie del progetto"}
          onClick={() => void choose(true)}
          className={option(inherit)}
        >
          Progetto
        </button>
        <button type="button" role="radio" aria-checked={!inherit} title="Uno stile solo per questa storia: il progetto non cambia" onClick={() => void choose(false)} className={option(!inherit)}>
          Solo storia
        </button>
      </div>
      <ErrorNote error={run.error} />
    </div>
  );
}
