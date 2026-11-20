import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api, get } from "../api";
import { onWorkEvent, type WorkEvent } from "../events";
import { askConfirm } from "./ConfirmDialog";
import { Badge, Button, cx } from "./ui";

/**
 * Sessioni di lavoro degli agent, in basso a destra su ogni pagina (montato una
 * volta nella Shell). Chi sta modificando cosa, con il tasto per toglierla a un
 * agent esterno; quando un agent esterno finisce, il suo riassunto resta qui
 * finché non lo chiudi. Le sezioni occupate rifiutano le modifiche a mano (423).
 */

interface Lease {
  id: string;
  kind: "external" | "chat";
  agent: string;
  intent: string;
  labels: string[];
  startedAt: string;
}

interface Note {
  id: string;
  title: string;
  text: string;
}

function since(iso: string): string {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  return m < 1 ? "da meno di un minuto" : m === 1 ? "da 1 minuto" : `da ${m} minuti`;
}

function noteOf(e: WorkEvent): Note | undefined {
  const l = e.lease;
  if (l.kind !== "external") return undefined;
  if (e.action === "done") return { id: `${l.id}:done`, title: `${l.agent} ha finito`, text: l.summary || l.intent };
  if (e.action === "expired")
    return { id: `${l.id}:expired`, title: `Sessione di ${l.agent} scaduta`, text: `«${l.intent}»: dopo un quarto d'ora senza attività le sezioni sono tornate modificabili.` };
  return undefined;
}

export function WorkHost() {
  const qc = useQueryClient();
  const { data: leases = [] } = useQuery({ queryKey: ["work"], queryFn: () => get<Lease[]>("/work") });
  const [notes, setNotes] = useState<Note[]>([]);
  const [, tick] = useState(0);

  useEffect(
    () =>
      onWorkEvent((e) => {
        const n = noteOf(e);
        if (n) setNotes((prev) => [...prev.filter((x) => x.id !== n.id), n]);
      }),
    [],
  );
  // i minuti trascorsi si aggiornano da soli
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  const revoke = async (l: Lease) => {
    const ok = await askConfirm({
      title: `Togliere la sessione a ${l.agent}?`,
      message: `Le sezioni che sta usando tornano subito modificabili. Alla prossima chiamata ${l.agent} riceve un errore e si ferma.`,
      confirmLabel: "Togli la sessione",
      danger: true,
    });
    if (!ok) return;
    await api("POST", `/work/${l.id}/revoke`).catch(() => undefined);
    void qc.invalidateQueries({ queryKey: ["work"] });
  };

  const busy = leases.filter((l) => l.labels.length);
  if (!busy.length && !notes.length) return null;
  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-[22rem] max-w-[calc(100vw-2rem)] flex-col gap-2">
      {busy.map((l) => (
        <div
          key={l.id}
          role="status"
          className={cx(
            "pointer-events-auto rounded-xl bg-white p-3 text-sm shadow-lg ring-1 dark:bg-zinc-900",
            l.kind === "external" ? "ring-accent/40" : "ring-zinc-200 dark:ring-zinc-700",
          )}
        >
          <div className="flex items-center gap-2">
            <span className="size-2 shrink-0 animate-pulse rounded-full bg-accent" aria-hidden />
            <p className="min-w-0 flex-1 truncate font-medium">{l.agent} sta lavorando</p>
            <span className="shrink-0 text-xs text-zinc-500">{since(l.startedAt)}</span>
          </div>
          {l.kind === "external" && <p className="mt-1 text-zinc-600 dark:text-zinc-400">«{l.intent}»</p>}
          <div className="mt-2 flex flex-wrap gap-1">
            {l.labels.map((label) => (
              <Badge key={label} tone={l.kind === "external" ? "accent" : "neutral"}>
                {label}
              </Badge>
            ))}
          </div>
          <p className="mt-2 text-xs text-zinc-500">Queste sezioni sono in sola lettura finché non ha finito.</p>
          {l.kind === "external" && (
            <div className="mt-2 flex justify-end">
              <Button size="sm" variant="danger" onClick={() => void revoke(l)}>
                Togli a {l.agent}
              </Button>
            </div>
          )}
        </div>
      ))}
      {notes.map((n) => (
        <div key={n.id} role="status" className="pointer-events-auto rounded-xl bg-white p-3 text-sm shadow-lg ring-1 ring-emerald-200 dark:bg-zinc-900 dark:ring-emerald-900">
          <div className="flex items-start gap-2">
            <p className="min-w-0 flex-1 font-medium">{n.title}</p>
            <button
              type="button"
              aria-label="Chiudi"
              onClick={() => setNotes((prev) => prev.filter((x) => x.id !== n.id))}
              className="-mt-1 -mr-1 rounded-md px-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-ink dark:hover:bg-zinc-800"
            >
              ×
            </button>
          </div>
          <p className="mt-1 whitespace-pre-line text-zinc-600 dark:text-zinc-400">{n.text}</p>
        </div>
      ))}
    </div>
  );
}
