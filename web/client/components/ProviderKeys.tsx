import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, get, type ProviderInfo } from "../api";
import { askConfirm } from "./ConfirmDialog";
import { cardClass } from "./section";
import { Badge, Button, cx, ErrorNote, Input, Spinner } from "./ui";

/**
 * Provider dei modelli e le loro chiavi API. Una chiave incollata qui resta
 * sul server (web/data/secrets.json) e non torna mai nel browser: si vedono
 * solo le ultime cifre. "Prova" fa una chiamata gratuita al provider.
 */

const USE: Record<ProviderInfo["id"], string> = {
  openai: "GPT per la chat, GPT Image per le immagini",
  anthropic: "Claude per la chat; non genera immagini",
  openrouter: "una sola chiave per centinaia di modelli: chat e immagini (Gemini, FLUX, Seedream…)",
  xai: "Grok per la chat, Grok Imagine per le immagini",
};

export function ProviderKeys() {
  const providers = useQuery({ queryKey: ["providers"], queryFn: () => get<ProviderInfo[]>("/providers") });
  if (providers.error) return <ErrorNote error={providers.error} />;
  if (!providers.data) return <p className="text-sm text-zinc-500">Carico…</p>;
  return (
    <div className="space-y-4">
      {providers.data.map((p) => (
        <ProviderCard key={p.id} p={p} />
      ))}
      <p className="text-xs text-zinc-400">
        Le chiavi incollate qui restano su questo computer, nella cartella dei dati della web app, leggibili solo dal tuo utente. Una chiave salvata qui vale più di
        quella del file .env; togliendola si torna a quella del .env.
      </p>
    </div>
  );
}

function ProviderCard({ p }: { p: ProviderInfo }) {
  const qc = useQueryClient();
  const [key, setKey] = useState("");
  const refresh = (list: ProviderInfo[]) => {
    qc.setQueryData(["providers"], list);
    for (const k of [["models"], ["status"], ["image-models"], ["image-estimate"]]) void qc.invalidateQueries({ queryKey: k });
  };
  const save = useMutation({
    mutationFn: () => api<ProviderInfo[]>("PUT", `/providers/${p.id}/key`, { key }),
    onSuccess: (list) => {
      setKey("");
      test.reset();
      refresh(list);
    },
  });
  const remove = useMutation({
    mutationFn: () => api<ProviderInfo[]>("DELETE", `/providers/${p.id}/key`),
    onSuccess: (list) => {
      test.reset();
      refresh(list);
    },
  });
  const test = useMutation({ mutationFn: () => api<{ ok: boolean; detail: string }>("POST", `/providers/${p.id}/test`) });

  return (
    <section className={cx(cardClass, "space-y-3 p-5")}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto text-base font-semibold">{p.label}</h3>
        {p.chat && <Badge>chat</Badge>}
        {p.images && <Badge>immagini</Badge>}
        {p.source === "app" ? (
          <Badge tone="ok">chiave salvata qui {p.hint}</Badge>
        ) : p.source === "env" ? (
          <Badge tone="ok">chiave dal file .env {p.hint}</Badge>
        ) : (
          <Badge tone="bad">nessuna chiave</Badge>
        )}
      </div>
      <p className="text-sm text-zinc-500">{USE[p.id]}</p>

      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (key.trim()) save.mutate();
        }}
      >
        <Input
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder={p.source === "none" ? `Incolla la chiave ${p.label}` : "Incolla una chiave nuova per sostituirla"}
          className="min-w-0 flex-1 font-mono"
          aria-label={`Chiave API ${p.label}`}
        />
        <Button type="submit" variant="primary" disabled={!key.trim() || save.isPending}>
          {save.isPending ? "Salvo…" : "Salva la chiave"}
        </Button>
      </form>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={p.source === "none" || test.isPending} onClick={() => test.mutate()}>
          {test.isPending ? <Spinner /> : null}
          Prova la chiave
        </Button>
        {p.source === "app" && (
          <Button
            size="sm"
            variant="ghost"
            disabled={remove.isPending}
            onClick={async () => {
              const ok = await askConfirm({
                title: `Togliere la chiave ${p.label}?`,
                message: "La chiave salvata qui viene cancellata. Se il file .env ne ha una, si torna a usare quella.",
                confirmLabel: "Togli la chiave",
                danger: true,
              });
              if (ok) remove.mutate();
            }}
          >
            Togli la chiave
          </Button>
        )}
        <a href={p.keysUrl} target="_blank" rel="noreferrer" className="ml-auto text-xs text-zinc-500 underline-offset-2 hover:text-ink hover:underline dark:hover:text-zinc-200">
          Dove si crea la chiave ↗
        </a>
      </div>
      {test.data && (
        <p className={cx("rounded-lg px-3 py-2 text-sm", test.data.ok ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300")}>
          {test.data.ok ? "Funziona. " : "Non funziona. "}
          {test.data.detail}
        </p>
      )}
      <ErrorNote error={save.error ?? remove.error ?? test.error} />
    </section>
  );
}
