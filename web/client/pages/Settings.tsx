import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { api, get, type ModelsResponse } from "../api";
import { SectionLayout } from "../components/Shell";
import { cardClass } from "../components/section";
import { Badge, Button, cx, ErrorNote, Input, Label } from "../components/ui";

/**
 * Impostazioni della web app (web/data/settings.json): motore e qualità delle
 * immagini, tetti di spesa, modello di default della chat. Valgono per tutti
 * i progetti; ogni chat può poi cambiare modello dal suo menu.
 */

type Engine = "openai" | "comfyui" | "drawthings" | "mock";
type Quality = "low" | "medium" | "high" | "xhigh" | "max";

/** Come GET/PUT /api/settings (web/server/settings.ts). */
interface Settings {
  chat: { model?: string; effort: string };
  images: { engine?: Engine; quality?: Quality; thumbQuality?: Quality; lettering?: "model" | "code" };
  budget: { totalUsd?: number; autopilotRunUsd: number };
}

interface Status {
  dataDir: string;
  engines: { id: Engine; supportsRefs: boolean; default: boolean; ok: boolean; detail?: string }[];
  budget: { limitUsd: number; spentUsd: number; remainingUsd: number; inFlightUsd: number; calls: number };
}

const ENGINE: Record<Engine, { label: string; hint: string }> = {
  openai: { label: "OpenAI", hint: "gpt-image, a pagamento, la qualità migliore" },
  comfyui: { label: "ComfyUI", hint: "in locale, gratis" },
  drawthings: { label: "Draw Things", hint: "in locale sul Mac, gratis" },
  mock: { label: "Finto", hint: "immagini segnaposto, per provare senza spendere" },
};

const QUALITY: Record<Quality, string> = { low: "bassa", medium: "media", high: "alta", xhigh: "molto alta", max: "massima" };
const EFFORTS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];

const select =
  "w-full rounded-lg bg-white px-3 py-2 text-sm ring-1 ring-zinc-300 outline-none focus:ring-2 focus:ring-accent dark:bg-zinc-900 dark:ring-zinc-700";

const usd = (n: number) => `$${n.toFixed(2)}`;

export function SettingsPage() {
  const settings = useQuery({ queryKey: ["settings"], queryFn: () => get<Settings>("/settings") });
  const status = useQuery({ queryKey: ["status"], queryFn: () => get<Status>("/status") });
  const models = useQuery({ queryKey: ["models"], queryFn: () => get<ModelsResponse>("/chats/models"), staleTime: 60_000 });

  return (
    <SectionLayout title="Impostazioni" chat={null}>
      {settings.error ? (
        <ErrorNote error={settings.error} />
      ) : !settings.data ? (
        <p className="text-sm text-zinc-500">Carico…</p>
      ) : (
        // il form riparte dai valori salvati ogni volta che cambiano sul server
        <SettingsForm key={JSON.stringify(settings.data)} saved={settings.data} status={status.data} statusError={status.error} models={models.data} />
      )}
    </SectionLayout>
  );
}

function SettingsForm({ saved, status, statusError, models }: { saved: Settings; status?: Status; statusError: unknown; models?: ModelsResponse }) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Settings>(saved);
  const [total, setTotal] = useState(saved.budget.totalUsd?.toString() ?? "");
  const [run, setRun] = useState(saved.budget.autopilotRunUsd.toString());
  const save = useMutation({
    mutationFn: (s: Settings) => api<Settings>("PUT", "/settings", s),
    onSuccess: (s) => {
      qc.setQueryData(["settings"], s);
      void qc.invalidateQueries({ queryKey: ["status"] });
      void qc.invalidateQueries({ queryKey: ["models"] });
    },
  });

  const images = (p: Partial<Settings["images"]>) => setDraft((d) => ({ ...d, images: { ...d.images, ...p } }));
  const chat = (p: Partial<Settings["chat"]>) => setDraft((d) => ({ ...d, chat: { ...d.chat, ...p } }));

  const totalUsd = total.trim() ? Number(total.replace(",", ".")) : undefined;
  const runUsd = Number(run.replace(",", "."));
  const invalid = (totalUsd !== undefined && !(totalUsd > 0)) || !(runUsd > 0);
  const next: Settings = { ...draft, budget: { totalUsd, autopilotRunUsd: runUsd } };
  const dirty = JSON.stringify(next) !== JSON.stringify(saved);

  const currentEngine = draft.images.engine ?? status?.engines.find((e) => e.default)?.id;
  const allModels = models?.providers.flatMap((p) => p.models) ?? [];
  const modelInfo = allModels.find((m) => m.ref === (draft.chat.model ?? models?.default));
  const efforts = modelInfo ? (modelInfo.reasoning ? modelInfo.thinkingLevels : ["off"]) : EFFORTS;

  return (
    <div className="max-w-3xl space-y-8">
      <Card title="Immagini" hint="valgono per tutte le storie; la chat può chiedere una qualità diversa per un singolo lavoro">
        <div>
          <Label>Motore</Label>
          {statusError ? <ErrorNote error={statusError} /> : null}
          <div className="grid gap-2 sm:grid-cols-2">
            {(status?.engines.map((e) => e.id) ?? (Object.keys(ENGINE) as Engine[])).map((id) => {
              const health = status?.engines.find((e) => e.id === id);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => images({ engine: id })}
                  className={cx(
                    "rounded-xl p-3 text-left ring-1 transition",
                    currentEngine === id ? "bg-accent-soft/60 ring-2 ring-accent dark:bg-orange-950/40" : "ring-zinc-200 hover:ring-zinc-300 dark:ring-zinc-700",
                  )}
                >
                  <span className="flex items-center gap-2">
                    <span className="mr-auto font-medium">{ENGINE[id]?.label ?? id}</span>
                    {health && <Badge tone={health.ok ? "ok" : "bad"}>{health.ok ? "pronto" : "non raggiungibile"}</Badge>}
                  </span>
                  <span className="mt-0.5 block text-xs text-zinc-500">{ENGINE[id]?.hint}</span>
                  {health?.detail && <span className="mt-1 block text-[11px] text-zinc-400">{health.detail}</span>}
                  {health && !health.supportsRefs && <span className="mt-1 block text-[11px] text-zinc-400">non usa immagini di riferimento: i personaggi possono cambiare tra le vignette</span>}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <Label hint="vignette, personaggi, copertine">Qualità</Label>
            <QualitySelect value={draft.images.quality} onChange={(quality) => images({ quality })} />
          </label>
          <label className="block">
            <Label hint="bozze dello storyboard">Qualità delle bozze</Label>
            <QualitySelect value={draft.images.thumbQuality} onChange={(thumbQuality) => images({ thumbQuality })} />
          </label>
        </div>

        <div>
          <Label>Nuvolette</Label>
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                ["model", "Disegnate nell'immagine", "più belle e integrate; per cambiare un testo si ridisegna la vignetta"],
                ["code", "Aggiunte dopo", "testi modificabili gratis, aspetto più semplice"],
              ] as const
            ).map(([id, label, hint]) => (
              <button
                key={id}
                type="button"
                onClick={() => images({ lettering: id })}
                className={cx(
                  "rounded-xl p-3 text-left ring-1 transition",
                  (draft.images.lettering ?? "model") === id ? "bg-accent-soft/60 ring-2 ring-accent dark:bg-orange-950/40" : "ring-zinc-200 hover:ring-zinc-300 dark:ring-zinc-700",
                )}
              >
                <span className="block font-medium">{label}</span>
                <span className="mt-0.5 block text-xs text-zinc-500">{hint}</span>
              </button>
            ))}
          </div>
        </div>
      </Card>

      <Card title="Spesa" hint="tetti di spesa per le immagini a pagamento">
        {status && (
          <div className="grid grid-cols-3 gap-3">
            <Stat label="Spesi" value={usd(status.budget.spentUsd)} sub={`${status.budget.calls} ${status.budget.calls === 1 ? "immagine" : "immagini"}`} />
            <Stat label="Restano" value={usd(status.budget.remainingUsd)} sub={status.budget.inFlightUsd > 0 ? `${usd(status.budget.inFlightUsd)} in corso` : undefined} />
            <Stat label="Tetto attuale" value={usd(status.budget.limitUsd)} />
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <Label hint="in dollari">Tetto totale</Label>
            <Input inputMode="decimal" value={total} placeholder={status ? String(status.budget.limitUsd) : "predefinito"} onChange={(e) => setTotal(e.target.value)} />
          </label>
          <label className="block">
            <Label hint="in dollari">Tetto per una corsa in autonomia</Label>
            <Input inputMode="decimal" value={run} onChange={(e) => setRun(e.target.value)} />
          </label>
        </div>
        {invalid && <p className="text-xs text-red-600">I tetti devono essere numeri maggiori di zero.</p>}
      </Card>

      <Card title="Chat" hint="il modello di partenza delle nuove chat; ognuna lo può cambiare dal suo menu">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <Label>Modello</Label>
            <select value={draft.chat.model ?? ""} onChange={(e) => chat({ model: e.target.value || undefined })} className={select}>
              {!draft.chat.model && <option value="">Automatico{models?.default ? ` (${models.default})` : ""}</option>}
              {models?.providers.map((p) => (
                <optgroup key={p.provider} label={`${p.provider}${p.configured ? "" : " · non configurato"}`}>
                  {p.models.map((m) => (
                    <option key={m.ref} value={m.ref} disabled={!p.configured}>
                      {m.name}
                    </option>
                  ))}
                </optgroup>
              ))}
              {draft.chat.model && !allModels.some((m) => m.ref === draft.chat.model) && <option value={draft.chat.model}>{draft.chat.model}</option>}
            </select>
          </label>
          <label className="block">
            <Label>Ragionamento</Label>
            <select value={draft.chat.effort} onChange={(e) => chat({ effort: e.target.value })} className={select}>
              {[...new Set([...efforts, draft.chat.effort])].map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        </div>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" disabled={!dirty || invalid || save.isPending} onClick={() => save.mutate(next)}>
          {save.isPending ? "Salvo…" : "Salva"}
        </Button>
        {dirty && (
          <Button
            variant="ghost"
            disabled={save.isPending}
            onClick={() => {
              setDraft(saved);
              setTotal(saved.budget.totalUsd?.toString() ?? "");
              setRun(saved.budget.autopilotRunUsd.toString());
            }}
          >
            Annulla le modifiche
          </Button>
        )}
        {!dirty && save.isSuccess && <span className="text-sm text-emerald-600 dark:text-emerald-400">Salvato.</span>}
        <ErrorNote error={save.error} />
      </div>

      {status && <p className="text-xs text-zinc-400">Dati della web app in {status.dataDir}</p>}
    </div>
  );
}

function Card({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className={cx(cardClass, "space-y-5 p-5")}>
      <div>
        <p className="text-xs tracking-wide text-zinc-400 uppercase">{title}</p>
        {hint && <p className="mt-0.5 text-xs text-zinc-500">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl bg-zinc-50 px-3 py-2 dark:bg-zinc-950">
      <p className="text-[11px] tracking-wide text-zinc-400 uppercase">{label}</p>
      <p className="text-lg font-semibold tabular-nums">{value}</p>
      {sub && <p className="text-[11px] text-zinc-500">{sub}</p>}
    </div>
  );
}

/** Qualità; "predefinita" c'è solo finché non è mai stata scelta (il salvataggio non la può togliere). */
function QualitySelect({ value, onChange }: { value?: Quality; onChange: (q: Quality) => void }) {
  return (
    <select value={value ?? ""} onChange={(e) => e.target.value && onChange(e.target.value as Quality)} className={select}>
      {!value && <option value="">Predefinita</option>}
      {(Object.keys(QUALITY) as Quality[]).map((q) => (
        <option key={q} value={q}>
          {QUALITY[q]}
        </option>
      ))}
    </select>
  );
}
