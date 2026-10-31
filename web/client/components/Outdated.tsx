import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, get, type ImpactChange, type ImpactPreview, type OutdatedSummary } from "../api";
import { askConfirm } from "./ConfirmDialog";
import { Icon, ICON, PrimaryButton, SmallButton } from "./section";
import { ErrorNote } from "./ui";

/**
 * Immagini da aggiornare a livello di storia: riepilogo con i motivi,
 * "Rigenera quelle pronte" (prima model sheet e ambienti, poi le vignette che
 * li usano) e "Va bene così". In più la conferma con l'impatto di una modifica.
 */

const usd = (n: number) => `$${n.toFixed(2)}`;

export function OutdatedPanel({ storyId, className }: { storyId: string; className?: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const summary = useQuery({ queryKey: ["story", storyId, "outdated"], queryFn: () => get<OutdatedSummary>(`/stories/${storyId}/outdated`) });
  const run = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["story", storyId] }),
  });
  const s = summary.data;
  if (!s?.items.length) return null;

  const regenerate = async () => {
    const ok = await askConfirm({
      title: `Ridisegnare ${s.readyText}?`,
      message: [
        s.counts.characters || s.counts.locations ? "Model sheet e ambienti nuovi diventano subito quelli in uso (i vestiti del guardaroba si ridisegnano da soli); le versioni di prima restano tra le versioni." : "",
        s.readyCostUsd ? `Costo stimato: circa ${usd(s.readyCostUsd)}.` : "",
        s.waiting ? `${s.waiting} ${s.waiting === 1 ? "vignetta aspetta" : "vignette aspettano"} le nuove model sheet: le rigeneri dopo.` : "",
      ]
        .filter(Boolean)
        .join(" "),
      confirmLabel: "Ridisegna",
    });
    if (ok) run.mutate(() => api("POST", `/stories/${storyId}/outdated/regenerate`, {}));
  };
  const acceptAll = async () => {
    if (await askConfirm({ title: "Tenerle tutte come sono?", message: "Non risulteranno più da aggiornare. Puoi sempre ridisegnarle più avanti.", confirmLabel: "Va bene così" }))
      run.mutate(() => api("POST", `/stories/${storyId}/outdated/accept`, {}));
  };

  return (
    <section className={`rounded-2xl bg-amber-50 p-5 ring-1 ring-amber-200 dark:bg-amber-950/40 dark:ring-amber-900 ${className ?? ""}`}>
      <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 font-medium text-amber-900 dark:text-amber-200">
            <Icon d={ICON.clock} className="size-4" />
            Da aggiornare: {s.text}
          </p>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Disegnate prima di alcune modifiche alla storia: restano come sono finché non le ridisegni.
            {s.waiting > 0 && ` ${s.waiting} ${s.waiting === 1 ? "vignetta aspetta" : "vignette aspettano"} prima le nuove model sheet o i nuovi ambienti.`}
          </p>
          <button type="button" onClick={() => setOpen((o) => !o)} className="mt-1 text-xs text-amber-800 hover:underline dark:text-amber-300">
            {open ? "Nascondi i dettagli" : "Perché?"}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {s.ready.length > 0 && (
            <PrimaryButton disabled={run.isPending} onClick={regenerate}>
              Ridisegna {s.ready.length === s.items.length ? "tutto" : `le pronte (${s.ready.length})`}
              {s.readyCostUsd > 0 && <span className="ml-1 font-normal opacity-80">· ~{usd(s.readyCostUsd)}</span>}
            </PrimaryButton>
          )}
          <SmallButton disabled={run.isPending} onClick={acceptAll}>
            Va bene così
          </SmallButton>
        </div>
      </div>
      {open && (
        <ul className="mt-3 space-y-1.5 border-t border-amber-200 pt-3 text-sm dark:border-amber-900">
          {s.items.map((e) => (
            <li key={`${e.kind}:${e.id}`}>
              <span className="font-medium">{e.label.charAt(0).toUpperCase() + e.label.slice(1)}</span>
              <span className="text-zinc-600 dark:text-zinc-400"> — {e.reasons.join("; ")}</span>
              {e.first?.length ? <span className="text-xs text-amber-800 dark:text-amber-300"> · prima {e.first.join(", ")}</span> : null}
            </li>
          ))}
        </ul>
      )}
      <ErrorNote error={run.error} />
    </section>
  );
}

/**
 * Prima di una modifica dall'interfaccia: se fa invecchiare immagini già
 * disegnate chiede conferma dicendo quante; altrimenti procede senza dialogo.
 */
export async function confirmImpact(storyId: string, change: ImpactChange, opts: { title: string; confirmLabel: string }): Promise<boolean> {
  const impact = await api<ImpactPreview>("POST", `/stories/${storyId}/impact`, change).catch(() => undefined);
  if (!impact?.items.length) return true;
  return askConfirm({
    title: opts.title,
    message: `Diventano da aggiornare: ${impact.text}. Restano come sono finché non le ridisegni.`,
    confirmLabel: opts.confirmLabel,
  });
}
