import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, NavLink, useParams } from "react-router";
import {
  api,
  get,
  settingsQuery,
  type AppSettings,
  type Engine,
  type ImageEstimate,
  type ImageModelsResponse,
  type ModelInfo,
  type ModelsResponse,
  type PaidEngine,
  type ProviderInfo,
  type Quality,
  type StudioStatus,
} from "../api";
import { ProviderKeys } from "../components/ProviderKeys";
import { cardClass } from "../components/section";
import { SectionLayout } from "../components/Shell";
import { SpendingDashboard, usd } from "../components/SpendingDashboard";
import { Badge, Button, cx, ErrorNote, Input, Label } from "../components/ui";

/**
 * Impostazioni della web app, divise in sezioni con una barra laterale:
 * immagini (motore, modello, qualità e quanto costano), modelli di chat,
 * provider e chiavi e spesa (dashboard e tetti). Le modifiche
 * delle sezioni restano in sospeso finché non si salva, anche cambiando
 * sezione; le chiavi dei provider invece si salvano subito, a parte.
 */

const SECTIONS = [
  { id: "images", label: "Immagini", hint: "motore, modello e costo" },
  { id: "models", label: "Modelli di chat", hint: "il modello dell'agent" },
  { id: "providers", label: "Provider e chiavi", hint: "OpenAI, Anthropic, OpenRouter, xAI" },
  { id: "spending", label: "Spesa", hint: "quanto costa, tetti" },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];

const ENGINE: Record<Engine, { label: string; hint: string; provider?: ProviderInfo["id"] }> = {
  openai: { label: "OpenAI", hint: "GPT Image, a pagamento: la qualità migliore", provider: "openai" },
  openrouter: { label: "OpenRouter", hint: "molti modelli con una chiave: Gemini, FLUX, Seedream…", provider: "openrouter" },
  xai: { label: "xAI Grok", hint: "Grok Imagine, prezzo fisso a immagine", provider: "xai" },
  comfyui: { label: "ComfyUI", hint: "in locale, gratis" },
  drawthings: { label: "Draw Things", hint: "in locale sul Mac, gratis" },
  mock: { label: "Finto", hint: "immagini segnaposto, per provare senza spendere" },
};
const PAID: Engine[] = ["openai", "openrouter", "xai"];
const isPaid = (e?: Engine): e is PaidEngine => Boolean(e && PAID.includes(e));

const QUALITY: Record<Quality, string> = { low: "bassa", medium: "media", high: "alta", xhigh: "molto alta", max: "massima" };
const EFFORTS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];
const PROVIDER_LABEL: Record<string, string> = { openai: "OpenAI", anthropic: "Anthropic", openrouter: "OpenRouter", xai: "xAI Grok" };

const select =
  "w-full rounded-lg bg-white px-3 py-2 text-sm ring-1 ring-zinc-300 outline-none focus:ring-2 focus:ring-accent dark:bg-zinc-900 dark:ring-zinc-700";

export function SettingsPage() {
  const { section } = useParams();
  const settings = useQuery(settingsQuery);
  const status = useQuery({ queryKey: ["status"], queryFn: () => get<StudioStatus>("/status") });
  const models = useQuery({ queryKey: ["models"], queryFn: () => get<ModelsResponse>("/chats/models"), staleTime: 60_000 });
  const providers = useQuery({ queryKey: ["providers"], queryFn: () => get<ProviderInfo[]>("/providers") });

  // cambiando sezione si riparte dall'inizio della pagina
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    top.current?.closest(".overflow-y-auto")?.scrollTo({ top: 0 });
  }, [section]);

  if (!SECTIONS.some((s) => s.id === section)) return <Navigate to="/settings/images" replace />;
  const current = section as SectionId;

  return (
    <SectionLayout title="Impostazioni" chat={null}>
      <div ref={top} />
      <div className="grid gap-8 md:grid-cols-[13rem_1fr]">
        <nav className="space-y-0.5 self-start md:sticky md:top-0" aria-label="Sezioni delle impostazioni">
          {SECTIONS.map((s) => (
            <NavLink
              key={s.id}
              to={`/settings/${s.id}`}
              className={({ isActive }) =>
                cx(
                  "block rounded-lg px-3 py-2",
                  isActive ? "bg-accent-soft text-accent dark:bg-orange-950 dark:text-orange-300" : "text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800",
                )
              }
            >
              <span className="block text-sm font-medium">{s.label}</span>
              <span className="block text-[11px] opacity-70">{s.hint}</span>
            </NavLink>
          ))}
        </nav>
        <div className="min-w-0">
          {settings.error ? (
            <ErrorNote error={settings.error} />
          ) : !settings.data ? (
            <p className="text-sm text-zinc-500">Carico…</p>
          ) : (
            // il form riparte dai valori salvati ogni volta che cambiano sul server
            <SettingsForm
              key={JSON.stringify(settings.data)}
              section={current}
              saved={settings.data}
              status={status.data}
              statusError={status.error}
              models={models.data}
              providers={providers.data}
            />
          )}
        </div>
      </div>
    </SectionLayout>
  );
}

interface FormProps {
  section: SectionId;
  saved: AppSettings;
  status?: StudioStatus;
  statusError: unknown;
  models?: ModelsResponse;
  providers?: ProviderInfo[];
}

function SettingsForm({ section, saved, status, statusError, models, providers }: FormProps) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<AppSettings>(saved);
  const [total, setTotal] = useState(saved.budget.totalUsd?.toString() ?? "");
  const [run, setRun] = useState(saved.budget.autopilotRunUsd.toString());
  const save = useMutation({
    // un valore tolto (modello automatico, nessun tetto totale) va al server come null
    mutationFn: (s: AppSettings) => api<AppSettings>("PUT", "/settings", JSON.parse(JSON.stringify(s, (_k, v: unknown) => (v === undefined ? null : v)))),
    onSuccess: (s) => {
      qc.setQueryData(["settings"], s);
      for (const k of [["status"], ["models"], ["image-models"], ["image-estimate"]]) void qc.invalidateQueries({ queryKey: k });
    },
  });

  const images = (p: Partial<AppSettings["images"]>) => setDraft((d) => ({ ...d, images: { ...d.images, ...p } }));
  const chat = (p: Partial<AppSettings["chat"]>) => setDraft((d) => ({ ...d, chat: { ...d.chat, ...p } }));

  const totalUsd = total.trim() ? Number(total.replace(",", ".")) : undefined;
  const runUsd = Number(run.replace(",", "."));
  const invalid = (totalUsd !== undefined && !(totalUsd > 0)) || !(runUsd > 0);
  const next: AppSettings = { ...draft, budget: { totalUsd, autopilotRunUsd: runUsd } };
  const dirty = JSON.stringify(next) !== JSON.stringify(saved);

  return (
    <div className="max-w-4xl space-y-6">
      {section === "images" && <ImagesSection draft={draft} images={images} status={status} statusError={statusError} providers={providers} />}
      {section === "models" && <ModelsSection draft={draft} chat={chat} models={models} />}
      {section === "providers" && (
        <SectionIntro title="Provider e chiavi" hint="le chiavi API dei servizi a pagamento: servono sia alla chat sia alle immagini">
          <ProviderKeys />
        </SectionIntro>
      )}
      {section === "spending" && (
        <SectionIntro title="Spesa" hint="immagini e chat, per giorno, progetto e modello; sotto, i tetti di spesa">
          <SpendingDashboard />
          <BudgetCard status={status} total={total} setTotal={setTotal} run={run} setRun={setRun} invalid={invalid} />
        </SectionIntro>
      )}

      {(dirty || save.isSuccess || save.error) && (
        <div className="sticky bottom-4 z-20 flex flex-wrap items-center gap-3 rounded-2xl bg-white/95 px-4 py-3 shadow-lg ring-1 ring-zinc-200 backdrop-blur dark:bg-zinc-900/95 dark:ring-zinc-700">
          {dirty ? (
            <>
              <span className="mr-auto text-sm text-zinc-600 dark:text-zinc-300">Modifiche non salvate</span>
              <Button
                variant="ghost"
                disabled={save.isPending}
                onClick={() => {
                  setDraft(saved);
                  setTotal(saved.budget.totalUsd?.toString() ?? "");
                  setRun(saved.budget.autopilotRunUsd.toString());
                }}
              >
                Annulla
              </Button>
              <Button variant="primary" disabled={invalid || save.isPending} onClick={() => save.mutate(next)}>
                {save.isPending ? "Salvo…" : "Salva"}
              </Button>
            </>
          ) : (
            save.isSuccess && <span className="text-sm text-emerald-600 dark:text-emerald-400">Salvato.</span>
          )}
          <ErrorNote error={save.error} />
        </div>
      )}

      {status && <p className="text-xs text-zinc-400">Dati della web app in {status.dataDir}</p>}
    </div>
  );
}

// --- Immagini

function ImagesSection({
  draft,
  images,
  status,
  statusError,
  providers,
}: {
  draft: AppSettings;
  images: (p: Partial<AppSettings["images"]>) => void;
  status?: StudioStatus;
  statusError: unknown;
  providers?: ProviderInfo[];
}) {
  const engine = draft.images.engine ?? status?.engines.find((e) => e.default)?.id;
  const model = isPaid(engine) ? draft.images.models[engine] : undefined;
  const keyOf = (id: Engine) => providers?.find((p) => p.id === ENGINE[id].provider);

  return (
    <SectionIntro title="Immagini" hint="valgono per tutte le storie; la chat può chiedere una qualità diversa per un singolo lavoro">
      <Card>
        <div>
          <Label>Motore</Label>
          <ErrorNote error={statusError} />
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {(status?.engines.map((e) => e.id) ?? (Object.keys(ENGINE) as Engine[])).map((id) => {
              const health = status?.engines.find((e) => e.id === id);
              const key = keyOf(id);
              const noKey = key?.source === "none";
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => images({ engine: id })}
                  className={cx(
                    "rounded-xl p-3 text-left ring-1 transition",
                    engine === id ? "bg-accent-soft/60 ring-2 ring-accent dark:bg-orange-950/40" : "ring-zinc-200 hover:ring-zinc-300 dark:ring-zinc-700",
                  )}
                >
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="mr-auto font-medium">{ENGINE[id]?.label ?? id}</span>
                    <span className="whitespace-nowrap">
                      {noKey ? <Badge tone="bad">manca la chiave</Badge> : health && <Badge tone={health.ok ? "ok" : "bad"}>{health.ok ? "pronto" : "non raggiungibile"}</Badge>}
                    </span>
                  </span>
                  <span className="mt-0.5 block text-xs text-zinc-500">{ENGINE[id]?.hint}</span>
                  {health?.detail && !noKey && <span className="mt-1 block text-[11px] text-zinc-400">{health.detail}</span>}
                  {health && !health.supportsRefs && <span className="mt-1 block text-[11px] text-zinc-400">non usa immagini di riferimento: i personaggi possono cambiare tra le vignette</span>}
                </button>
              );
            })}
          </div>
          {engine && keyOf(engine)?.source === "none" && (
            <p className="mt-2 text-xs text-red-600 dark:text-red-400">
              Per usare {ENGINE[engine].label} serve la sua chiave API:{" "}
              <Link to="/settings/providers" className="underline">
                aggiungila in Provider e chiavi
              </Link>
              .
            </p>
          )}
        </div>

        {isPaid(engine) && <ImageModelSelect engine={engine} value={model} quality={draft.images.quality} onChange={(m) => images({ models: { ...draft.images.models, [engine]: m } })} />}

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

      {engine && <CostEstimate engine={engine} model={model} quality={draft.images.quality} thumbQuality={draft.images.thumbQuality} />}
    </SectionIntro>
  );
}

/** Modello del motore a pagamento; nelle voci il costo stimato di una vignetta con la qualità scelta. */
function ImageModelSelect({ engine, value, quality, onChange }: { engine: PaidEngine; value?: string; quality?: Quality; onChange: (m: string | undefined) => void }) {
  const list = useQuery({
    queryKey: ["image-models", engine, quality],
    queryFn: () => get<ImageModelsResponse>(`/images/models?engine=${engine}${quality ? `&quality=${quality}` : ""}`),
    staleTime: 60_000,
    placeholderData: (prev) => (prev?.engine === engine ? prev : undefined),
  });
  const models = list.data?.models ?? [];
  // OpenRouter: raggruppati per chi fa il modello (google/, openai/, black-forest-labs/...)
  const groups = engine === "openrouter" ? [...new Set(models.map((m) => m.id.split("/")[0]!))] : [""];
  const option = (m: ImageModelsResponse["models"][number]) => (
    <option key={m.id} value={m.id}>
      {m.name.replace(/^[^:]+:\s*/, "")} · {m.panelUsd !== undefined ? `~${usd(m.panelUsd)} a vignetta` : "prezzo da scoprire"}
      {m.refs ? "" : " · senza riferimenti"}
    </option>
  );
  return (
    <label className="block">
      <Label hint={engine === "openrouter" ? `${models.length} modelli di immagini su OpenRouter` : undefined}>Modello</Label>
      <select value={value ?? ""} onChange={(e) => onChange(e.target.value || undefined)} className={select}>
        <option value="">Predefinito{list.data?.default ? ` (${list.data.default})` : ""}</option>
        {groups.map((g) =>
          g ? (
            <optgroup key={g} label={g}>
              {models.filter((m) => m.id.startsWith(`${g}/`)).map(option)}
            </optgroup>
          ) : (
            models.map(option)
          ),
        )}
        {value && !models.some((m) => m.id === value) && <option value={value}>{value}</option>}
      </select>
      <ErrorNote error={list.error} />
      {engine === "openai" && <span className="mt-1 block text-[11px] text-zinc-400">Le tavole intere disegnate in un colpo usano il modello per le tavole (gpt-image-2.5-sunburst).</span>}
    </label>
  );
}

/** Quanto costa un'immagine per ogni uso, con le scelte non ancora salvate; e la media vera dal registro. */
function CostEstimate({ engine, model, quality, thumbQuality }: { engine: Engine; model?: string; quality?: Quality; thumbQuality?: Quality }) {
  const params = new URLSearchParams({ engine, ...(model ? { model } : {}), ...(quality ? { quality } : {}), ...(thumbQuality ? { thumbQuality } : {}) });
  const est = useQuery({
    queryKey: ["image-estimate", engine, model, quality, thumbQuality],
    queryFn: () => get<ImageEstimate>(`/images/estimate?${params}`),
    placeholderData: (prev) => prev,
  });
  const e = est.data;
  return (
    <Card title="Stima del costo" hint={e?.paid ? `con ${e.model}, alle qualità scelte` : undefined}>
      <ErrorNote error={est.error} />
      {!e ? (
        <p className="text-sm text-zinc-500">Calcolo…</p>
      ) : !e.paid ? (
        <p className="text-sm text-zinc-600 dark:text-zinc-300">Gratis: {ENGINE[e.engine].label} gira sul tuo computer, non c'è niente da pagare.</p>
      ) : (
        <>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] tracking-wide text-zinc-400 uppercase">
                <th className="pb-2 font-medium">Immagine</th>
                <th className="pb-2 font-medium">Qualità</th>
                <th className="pb-2 text-right font-medium">Costo stimato</th>
              </tr>
            </thead>
            <tbody>
              {e.rows.map((r) => (
                <tr key={r.id} className="border-t border-zinc-100 dark:border-zinc-800">
                  <td className="py-1.5">{r.label}</td>
                  <td className="py-1.5 text-zinc-500">{QUALITY[r.quality]}</td>
                  <td className="py-1.5 text-right font-medium tabular-nums">{usd(r.usd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-zinc-50 px-4 py-3 dark:bg-zinc-950">
              <p className="text-[11px] tracking-wide text-zinc-400 uppercase">Un albo tipo</p>
              <p className="text-xl font-semibold tabular-nums">{usd(e.sample.usd)}</p>
              <p className="text-[11px] text-zinc-500">{e.sample.label}</p>
            </div>
            <div className="rounded-xl bg-zinc-50 px-4 py-3 dark:bg-zinc-950">
              <p className="text-[11px] tracking-wide text-zinc-400 uppercase">Costo vero finora</p>
              {e.history ? (
                <>
                  <p className="text-xl font-semibold tabular-nums">{usd(e.history.avgUsd)}</p>
                  <p className="text-[11px] text-zinc-500">media delle ultime {e.history.count} immagini con questo modello, dal registro spese</p>
                </>
              ) : (
                <p className="mt-1 text-xs text-zinc-500">Ancora nessuna immagine con questo modello.</p>
              )}
            </div>
          </div>
          <p className="text-[11px] text-zinc-400">
            {e.priced
              ? "Stime dal listino del provider; il costo vero di ogni immagine arriva dal provider e finisce nel registro spese."
              : "Questo modello non è nel listino: per i tetti di spesa conto $0.10 a immagine. Il costo vero arriva dal provider dopo la prima immagine."}
          </p>
        </>
      )}
    </Card>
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

// --- Modelli di chat

const per1M = (n: number) => (n === 0 ? "gratis" : `$${n < 1 ? n.toFixed(2) : Number(n.toFixed(2))}`);
const ctx = (n?: number) => (!n ? undefined : n >= 1_000_000 ? `${Number((n / 1_000_000).toFixed(1))}M` : `${Math.round(n / 1000)}K`);

function ModelsSection({ draft, chat, models }: { draft: AppSettings; chat: (p: Partial<AppSettings["chat"]>) => void; models?: ModelsResponse }) {
  const [query, setQuery] = useState("");
  const [provider, setProvider] = useState("");
  const [showAll, setShowAll] = useState(false);
  const all = models?.providers.flatMap((p) => p.models) ?? [];
  const selectedRef = draft.chat.model ?? models?.default;
  const selected = all.find((m) => m.ref === selectedRef);
  const efforts = selected ? (selected.reasoning ? selected.thinkingLevels : ["off"]) : EFFORTS;
  const q = query.trim().toLowerCase();
  const match = (m: ModelInfo) => !q || m.name.toLowerCase().includes(q) || m.ref.toLowerCase().includes(q);
  const LIMIT = 40;

  return (
    <SectionIntro title="Modelli di chat" hint="il modello di partenza delle nuove chat e dei sub-agent; ogni chat lo può cambiare dal suo menu">
      <Card>
        <div className="flex flex-wrap items-start gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] tracking-wide text-zinc-400 uppercase">Modello delle nuove chat</p>
            <p className="mt-0.5 font-semibold">
              {draft.chat.model ? (selected?.name ?? draft.chat.model) : `Automatico${selected ? ` · ${selected.name}` : ""}`}
            </p>
            {selected && (
              <p className="text-xs text-zinc-500">
                {selected.ref} · {per1M(selected.cost.input)} in / {per1M(selected.cost.output)} out per milione di token
              </p>
            )}
            {draft.chat.model && (
              <button type="button" onClick={() => chat({ model: undefined })} className="mt-1 text-left text-xs text-zinc-500 underline-offset-2 hover:text-ink hover:underline dark:hover:text-zinc-200">
                Torna ad automatico (il preferito del primo provider con la chiave)
              </button>
            )}
          </div>
          <label className="block w-48">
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

      <Card>
        <div className="flex flex-wrap items-center gap-2">
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cerca un modello (nome o id)" className="max-w-xs" aria-label="Cerca un modello" />
          <div className="flex flex-wrap gap-1">
            {["", ...(models?.providers.map((p) => p.provider) ?? [])].map((p) => (
              <button
                key={p || "all"}
                type="button"
                onClick={() => setProvider(p)}
                aria-pressed={provider === p}
                className={cx("rounded-full px-3 py-1 text-xs ring-1", provider === p ? "bg-zinc-900 text-white ring-zinc-900 dark:bg-zinc-100 dark:text-zinc-900" : "ring-zinc-300 hover:bg-zinc-50 dark:ring-zinc-700 dark:hover:bg-zinc-800")}
              >
                {p ? (PROVIDER_LABEL[p] ?? p) : "Tutti"}
              </button>
            ))}
          </div>
        </div>
        {!models ? (
          <p className="text-sm text-zinc-500">Carico i modelli…</p>
        ) : (
          <div className="space-y-5">
            {models.providers
              .filter((p) => !provider || p.provider === provider)
              .map((p) => {
                const list = p.models.filter(match);
                if (!list.length) return null;
                const shown = showAll || q ? list : list.slice(0, LIMIT);
                return (
                  <div key={p.provider}>
                    <div className="mb-1.5 flex items-center gap-2">
                      <h3 className="text-sm font-semibold">{PROVIDER_LABEL[p.provider] ?? p.provider}</h3>
                      <span className="text-xs text-zinc-400">{list.length} modelli</span>
                      {!p.configured && (
                        <Link to="/settings/providers" className="ml-auto">
                          <Badge tone="bad">manca la chiave: aggiungila</Badge>
                        </Link>
                      )}
                    </div>
                    <div className={cx("divide-y divide-zinc-100 rounded-xl ring-1 ring-zinc-200 dark:divide-zinc-800 dark:ring-zinc-800", !p.configured && "opacity-60")}>
                      {shown.map((m) => (
                        <button
                          key={m.ref}
                          type="button"
                          disabled={!p.configured}
                          onClick={() => chat({ model: m.ref })}
                          className={cx(
                            "flex w-full items-center gap-3 px-3 py-2 text-left text-sm first:rounded-t-xl last:rounded-b-xl disabled:cursor-not-allowed",
                            m.ref === selectedRef ? "bg-accent-soft/70 dark:bg-orange-950/50" : "hover:bg-zinc-50 dark:hover:bg-zinc-800/60",
                          )}
                        >
                          <span className={cx("size-3.5 shrink-0 rounded-full ring-1 ring-zinc-300 dark:ring-zinc-600", m.ref === selectedRef && "bg-accent ring-accent")} aria-hidden />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{m.name}</span>
                            <span className="block truncate text-[11px] text-zinc-400">
                              <span className="font-mono">{m.id}</span>
                              {[m.reasoning && "ragiona", m.vision && "vede le immagini", ctx(m.contextWindow) && `${ctx(m.contextWindow)} di contesto`]
                                .filter(Boolean)
                                .map((t) => ` · ${t}`)
                                .join("")}
                            </span>
                          </span>
                          <span className="shrink-0 text-right text-xs tabular-nums text-zinc-600 dark:text-zinc-300">
                            {per1M(m.cost.input)} / {per1M(m.cost.output)}
                            <span className="block text-[10px] text-zinc-400">in / out per 1M token</span>
                          </span>
                        </button>
                      ))}
                    </div>
                    {shown.length < list.length && (
                      <button type="button" onClick={() => setShowAll(true)} className="mt-1.5 text-xs text-zinc-500 underline-offset-2 hover:text-ink hover:underline dark:hover:text-zinc-200">
                        Mostra tutti i {list.length} modelli
                      </button>
                    )}
                  </div>
                );
              })}
            {models.providers.every((p) => !p.models.some(match)) && <p className="text-sm text-zinc-400">Nessun modello trovato.</p>}
          </div>
        )}
      </Card>
    </SectionIntro>
  );
}

// --- Spesa

function BudgetCard({
  status,
  total,
  setTotal,
  run,
  setRun,
  invalid,
}: {
  status?: StudioStatus;
  total: string;
  setTotal: (v: string) => void;
  run: string;
  setRun: (v: string) => void;
  invalid: boolean;
}) {
  return (
    <Card title="Tetti di spesa" hint="valgono per le immagini a pagamento; la chat non ha tetto">
      {status && (
        <div className="grid grid-cols-3 gap-3">
          <Stat label="Spesi in immagini" value={usd(status.budget.spentUsd)} sub={`${status.budget.calls} ${status.budget.calls === 1 ? "immagine" : "immagini"}`} />
          <Stat label="Restano" value={usd(status.budget.remainingUsd)} sub={status.budget.inFlightUsd > 0 ? `${usd(status.budget.inFlightUsd)} in corso` : undefined} />
          <Stat label="Tetto attuale" value={usd(status.budget.limitUsd)} />
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <Label hint="in dollari, per tutta la web app">Tetto totale</Label>
          <Input inputMode="decimal" value={total} placeholder={status ? String(status.budget.limitUsd) : "predefinito"} onChange={(e) => setTotal(e.target.value)} />
        </label>
        <label className="block">
          <Label hint="in dollari">Tetto per una corsa in autonomia</Label>
          <Input inputMode="decimal" value={run} onChange={(e) => setRun(e.target.value)} />
        </label>
      </div>
      {invalid && <p className="text-xs text-red-600">I tetti devono essere numeri maggiori di zero.</p>}
    </Card>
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

// --- pezzi comuni

function SectionIntro({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        {hint && <p className="text-sm text-zinc-500">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function Card({ title, hint, children }: { title?: string; hint?: string; children: ReactNode }) {
  return (
    <section className={cx(cardClass, "space-y-5 p-5")}>
      {title && (
        <div>
          <p className="text-xs tracking-wide text-zinc-400 uppercase">{title}</p>
          {hint && <p className="mt-0.5 text-xs text-zinc-500">{hint}</p>}
        </div>
      )}
      {children}
    </section>
  );
}
