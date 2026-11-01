import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { api, storyImage, type OutdatedItem, type Story, type StoryView } from "../api";
import { ChatPanel } from "../components/ChatPanel";
import { Lightbox } from "../components/Lightbox";
import { finalImage, PageSheet, PanelScript, PanelSketch, PanelStatus, panelLabel, storyPages, type Panel } from "../components/PageSheet";
import { SectionLayout } from "../components/Shell";
import { StoryImage } from "../components/StoryImage";
import {
  backLinkClass,
  busy,
  cardClass,
  DrawingEffect,
  Icon,
  ICON,
  Notice,
  OutdatedMark,
  OutdatedNote,
  OverlayActions,
  OverlayButton,
  PrimaryButton,
  SectionHeading,
  SectionLoading,
  SmallButton,
  useStory,
} from "../components/section";
import { askConfirm } from "../components/ConfirmDialog";
import { OutdatedPanel } from "../components/Outdated";
import { cx, ErrorNote } from "../components/ui";

/**
 * Sezione Produzione: le vignette finali al loro posto nelle tavole, con
 * l'avanzamento. Qui si avvia e si ferma la produzione (a pagamento con i
 * motori veri), si approvano o si rifanno le vignette; le correzioni si
 * chiedono alla chat.
 */

const TITLE = "Produzione";

const drawingPanel = (p: Panel) => busy(p.status);
const working = (v: StoryView) => v.productionJobs.queued + v.productionJobs.running > 0 || v.story.panels.some(drawingPanel);
/** Vignette che "Avvia la produzione" mette in coda: mai disegnate o fallite, e non già in coda. */
const toProduce = (s: Story) => s.panels.filter((p) => !drawingPanel(p) && (p.versions.length === 0 || p.status === "failed"));

export function ProductionPage() {
  const { pid, sid, panelId: routePanel } = useParams() as { pid: string; sid: string; panelId?: string };
  const [search, setSearch] = useSearchParams();
  const qc = useQueryClient();
  const story = useStory(sid, working);
  const run = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn(), onSuccess: () => qc.invalidateQueries({ queryKey: ["story", sid] }) });

  const s = story.data?.story;
  const panelId = routePanel ?? search.get("panel") ?? undefined;
  const selected = s?.panels.find((p) => p.id === panelId);
  const open = (id?: string) => setSearch(id ? { panel: id } : {});
  const chat = (
    <ChatPanel
      ctx={{ projectId: pid, storyId: sid, section: "production", entityKind: selected ? "panel" : undefined, entityId: selected?.id }}
      variant="float"
      suggestions={
        selected
          ? ["Correggi questa vignetta: ", "Rifai con un'altra inquadratura: ", "Il personaggio non somiglia: "]
          : s?.panels.length
            ? ["Approva tutte le vignette da approvare", "Rifai le vignette con errore", "Controlla la coerenza dei personaggi"]
            : ["Scrivi la sceneggiatura", "A che punto è la storia?"]
      }
    />
  );

  if (!s || !story.data) return <SectionLoading title={TITLE} error={story.error} />;
  const { productionJobs: jobs, productionSpentUsd } = story.data;

  const approve = (p: Panel) => run.mutate(() => api("POST", `/stories/${sid}/panels/${p.id}/review`, { ok: true, notes: "Approvata dall'autore" }));
  const regenerate = (p: Panel) => run.mutate(() => api("POST", `/stories/${sid}/panels/${p.id}/regenerate`, {}));

  if (selected) {
    const ordered = [...s.panels].sort((a, b) => a.page - b.page || a.index - b.index);
    const at = ordered.indexOf(selected);
    return (
      <SectionLayout
        title={panelLabel(selected)}
        actions={
          <>
            <SmallButton disabled={at <= 0} onClick={() => open(ordered[at - 1]?.id)}>
              ← Precedente
            </SmallButton>
            <SmallButton disabled={at >= ordered.length - 1} onClick={() => open(ordered[at + 1]?.id)}>
              Successiva →
            </SmallButton>
            <button type="button" onClick={() => open()} className={backLinkClass}>
              ← Tutte le tavole
            </button>
          </>
        }
        chat={chat}
      >
        <PanelDetail
          s={s}
          p={selected}
          outdated={story.data.outdated.panels[selected.id]}
          pending={run.isPending}
          error={run.error}
          onApprove={() => approve(selected)}
          onRegenerate={() => regenerate(selected)}
          onPick={(versionId) => run.mutate(() => api("PATCH", `/stories/${sid}/panels/${selected.id}`, { selectedVersionId: versionId }))}
        />
      </SectionLayout>
    );
  }

  if (s.panels.length === 0) {
    return (
      <SectionLayout title={TITLE} chat={chat}>
        <Notice title="Prima serve la sceneggiatura">
          La produzione disegna le vignette della sceneggiatura. Scrivila nella sezione{" "}
          <Link to={`/p/${pid}/s/${sid}/plot`} className="text-accent hover:underline">
            Trama
          </Link>
          , poi controlla le bozze in{" "}
          <Link to={`/p/${pid}/s/${sid}/storyboard`} className="text-accent hover:underline">
            Bozze e storyboard
          </Link>
          .
        </Notice>
      </SectionLayout>
    );
  }

  const todo = toProduce(s);
  const active = jobs.queued + jobs.running > 0 || s.panels.some(drawingPanel);
  const start = async () => {
    const n = todo.length;
    if (await askConfirm({ title: `Avviare la produzione di ${n} ${n === 1 ? "vignetta" : "vignette"}?`, message: "Con i motori reali ogni vignetta ha un costo.", confirmLabel: "Avvia la produzione" }))
      run.mutate(() => api("POST", `/stories/${sid}/production`, { panelIds: todo.map((p) => p.id), onlyMissing: false }));
  };

  return (
    <SectionLayout
      title={TITLE}
      actions={
        active ? (
          <SmallButton disabled={run.isPending} onClick={() => run.mutate(() => api("POST", `/stories/${sid}/production/cancel`, {}))}>
            Ferma la produzione
          </SmallButton>
        ) : (
          <PrimaryButton disabled={!todo.length || run.isPending} onClick={start}>
            {todo.length ? `Avvia la produzione (${todo.length})` : "Tutte le vignette sono disegnate"}
          </PrimaryButton>
        )
      }
      chat={chat}
    >
      {!s.style && (
        <Notice title="Manca lo stile grafico">
          Le vignette seguono lo stile della storia: sceglilo in{" "}
          <Link to={`/p/${pid}/s/${sid}/style`} className="text-accent hover:underline">
            Stile grafico
          </Link>{" "}
          prima di produrre.
        </Notice>
      )}
      <Progress s={s} costUsd={productionSpentUsd} active={active} queued={jobs.queued + jobs.running} />
      <OutdatedPanel storyId={sid} className="mb-6" />
      <ErrorNote error={run.error} />

      <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 xl:grid-cols-3">
        {storyPages(s).map((pg) => {
          const sheet = pg.page?.useSheet ? pg.page.sheet : undefined;
          return (
            <section key={pg.number}>
              <SectionHeading title={`Tavola ${pg.number}`} hint={sheet ? "tavola intera" : `${pg.panels.filter((p) => p.status === "approved").length}/${pg.panels.length} approvate`} />
              <PageSheet
                format={s.pageFormat}
                page={pg.page}
                panels={pg.panels}
                cover={sheet && <StoryImage storyId={sid} file={sheet.file} max={1000} alt={`Tavola ${pg.number}`} className="size-full object-cover" />}
                renderPanel={(p) => <PanelTile storyId={sid} p={p} outdated={story.data.outdated.panels[p.id]} pending={run.isPending} onOpen={() => open(p.id)} onApprove={() => approve(p)} onRegenerate={() => regenerate(p)} />}
              />
            </section>
          );
        })}
      </div>
    </SectionLayout>
  );
}

/** Avanzamento: barra sottile a segmenti (approvate, da approvare, errori) e costo speso. */
function Progress({ s, costUsd, active, queued }: { s: Story; costUsd: number; active: boolean; queued: number }) {
  const total = s.panels.length;
  const count = (st: Panel["status"]) => s.panels.filter((p) => p.status === st).length;
  const approved = count("approved");
  const review = count("review");
  const failed = count("failed");
  const pct = (n: number) => `${(n / total) * 100}%`;
  return (
    <section className={cx(cardClass, "mb-6 space-y-3 p-5")}>
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm">
        <p className="text-2xl font-semibold tracking-tight">
          {approved}
          <span className="text-base font-normal text-zinc-400">/{total} approvate</span>
          <span className="ml-2 text-sm font-normal text-zinc-400">({Math.round((approved / total) * 100)}%)</span>
        </p>
        <span className="text-accent">{review} da approvare</span>
        {failed > 0 && <span className="text-red-600 dark:text-red-400">{failed} con errore</span>}
        {active && <span className="text-amber-700 dark:text-amber-300">{queued} in lavorazione</span>}
        <span className="ml-auto text-zinc-500" title="Spesa per vignette e tavole di questa storia">
          Speso ${costUsd.toFixed(2)}
        </span>
      </div>
      <div className="flex h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
        <div className="bg-emerald-500" style={{ width: pct(approved) }} />
        <div className="bg-accent" style={{ width: pct(review) }} />
        <div className="bg-red-500" style={{ width: pct(failed) }} />
        {active && <div className="flex-1 animate-pulse bg-amber-200 dark:bg-amber-900" />}
      </div>
    </section>
  );
}

function PanelTile({
  storyId,
  p,
  outdated,
  pending,
  onOpen,
  onApprove,
  onRegenerate,
}: {
  storyId: string;
  p: Panel;
  outdated?: OutdatedItem;
  pending: boolean;
  onOpen: () => void;
  onApprove: () => void;
  onRegenerate: () => void;
}) {
  const img = finalImage(p);
  const shown = img ?? p.thumb;
  const drawing = drawingPanel(p);
  return (
    <div className="group relative size-full bg-zinc-50 ring-1 ring-zinc-800/80">
      <button type="button" onClick={onOpen} aria-label={`Apri ${panelLabel(p)}`} className="block size-full transition hover:brightness-95">
        {shown ? (
          <StoryImage storyId={storyId} file={shown.file} max={600} alt={panelLabel(p)} className={cx("size-full object-cover", (!img || drawing) && "opacity-40", !img && "grayscale")} />
        ) : (
          <PanelSketch p={p} />
        )}
      </button>
      {drawing && <DrawingEffect hasImage={Boolean(shown)} label={p.status === "queued" ? "In coda" : "Disegno…"} />}
      {!drawing && (
        <span className="absolute top-1.5 left-1.5 flex items-center gap-1">
          <span className="pointer-events-none">
            <PanelStatus status={p.status} />
          </span>
          {img && <OutdatedMark item={outdated} compact />}
        </span>
      )}
      {p.status === "failed" && p.error && (
        <p className="absolute inset-x-1.5 bottom-1.5 line-clamp-2 rounded-md bg-red-50/95 px-1.5 py-0.5 text-[10px] text-red-700 dark:bg-red-950/95 dark:text-red-300" title={p.error}>
          {p.error}
        </p>
      )}
      {!drawing && (p.status === "review" || p.status === "failed") && (
        <OverlayActions>
          {p.status === "review" && (
            <OverlayButton label="Approva" disabled={pending} onClick={onApprove}>
              <Icon d={ICON.check} />
            </OverlayButton>
          )}
          <OverlayButton label="Rigenera" disabled={pending} onClick={onRegenerate}>
            <Icon d={ICON.redraw} />
          </OverlayButton>
        </OverlayActions>
      )}
    </div>
  );
}

function PanelDetail({
  s,
  p,
  outdated,
  pending,
  error,
  onApprove,
  onRegenerate,
  onPick,
}: {
  s: Story;
  p: Panel;
  outdated?: OutdatedItem;
  pending: boolean;
  error: unknown;
  onApprove: () => void;
  onRegenerate: () => void;
  onPick: (versionId: string) => void;
}) {
  const [zoom, setZoom] = useState<{ src: string; label: string }>();
  const img = finalImage(p);
  const shown = img ?? p.thumb;
  const drawing = drawingPanel(p);
  const slot = s.pages.find((pg) => pg.number === p.page)?.slots[p.id];
  return (
    <div className="grid gap-8 md:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)_auto]">
      <div
        className="group relative self-start overflow-hidden rounded-2xl bg-zinc-100 ring-1 ring-zinc-200 dark:bg-zinc-800 dark:ring-zinc-800"
        style={{ aspectRatio: slot ? `${slot.w} / ${slot.h}` : "4 / 3" }}
      >
        <button type="button" disabled={!shown} onClick={() => shown && setZoom({ src: storyImage(s.id, shown.file, 2048), label: panelLabel(p) })} className="block size-full">
          {shown ? (
            <StoryImage storyId={s.id} file={shown.file} max={1200} alt={panelLabel(p)} className={cx("size-full object-cover", (!img || drawing) && "opacity-40", !img && "grayscale")} />
          ) : (
            <span className="flex size-full items-center justify-center px-6 text-center text-sm text-zinc-400">{drawing ? "" : "Ancora da disegnare"}</span>
          )}
        </button>
        {drawing && <DrawingEffect hasImage={Boolean(shown)} label={p.status === "queued" ? "In coda…" : "Sto disegnando…"} />}
        {!img && !drawing && p.thumb && (
          <span className="pointer-events-none absolute top-2 left-2 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-medium text-zinc-600 shadow-sm dark:bg-zinc-900/90 dark:text-zinc-300">bozza</span>
        )}
      </div>

      <aside className="space-y-5 text-sm">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <PanelStatus status={p.status} />
            {p.shot && <span className="text-xs tracking-wide text-zinc-400 uppercase">{p.shot}</span>}
          </div>
          <p className="text-base leading-relaxed">{p.description}</p>
        </div>

        {p.status === "failed" && p.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-red-700 dark:bg-red-950 dark:text-red-300">Non riuscita: {p.error}</p>}
        {img && !drawing && <OutdatedNote item={outdated} what="La vignetta" hint="Resta com'è finché non la rigeneri: «Rigenera» ne disegna una nuova versione e quella attuale resta tra le versioni." accept={{ storyId: s.id, kind: "panel", id: p.id }} />}
        {p.qa && (
          <div className={cx("rounded-xl px-4 py-3", p.qa.ok ? "bg-emerald-50 dark:bg-emerald-950/50" : "bg-accent-soft dark:bg-orange-950")}>
            <p className="text-xs tracking-wide text-zinc-500 uppercase">
              Controllo qualità · tentativo {p.qa.attempt} · {p.qa.ok ? "ok" : "da correggere"}
            </p>
            {p.qa.notes && <p className="mt-1 leading-relaxed">{p.qa.notes}</p>}
          </div>
        )}

        {!drawing && (
          <div className="flex flex-wrap gap-2">
            {p.status === "review" && (
              <PrimaryButton disabled={pending} onClick={onApprove}>
                Approva
              </PrimaryButton>
            )}
            {p.versions.length > 0 || p.status === "failed" ? (
              <SmallButton disabled={pending} title="Una nuova versione a pagamento; le precedenti restano" onClick={onRegenerate}>
                Rigenera
              </SmallButton>
            ) : null}
          </div>
        )}
        <ErrorNote error={error} />

        <PanelScript s={s} p={p} />
        {zoom && <Lightbox {...zoom} onClose={() => setZoom(undefined)} />}
      </aside>

      {p.versions.length > 1 && (
        <section className="md:col-span-2 xl:col-span-1">
          <p className="mb-2 text-xs tracking-wide text-zinc-400 uppercase">Versioni</p>
          <div className="-m-1 flex gap-3 overflow-x-auto p-1 xl:max-h-[32rem] xl:flex-col xl:overflow-x-visible xl:overflow-y-auto">
            {[...p.versions].reverse().map((v, i) => (
              <button
                key={v.id}
                type="button"
                disabled={pending}
                title={v.id === img?.id ? "Versione in uso" : `Usa la versione ${p.versions.length - i}`}
                onClick={() => v.id !== img?.id && onPick(v.id)}
                className={cx("relative w-28 shrink-0 overflow-hidden rounded-xl ring-2 transition xl:w-24", v.id === img?.id ? "ring-accent" : "ring-transparent hover:ring-zinc-300")}
              >
                <StoryImage storyId={s.id} file={v.file} max={300} alt="" className="aspect-[4/3] w-full object-cover" />
                <span className="absolute right-1 bottom-1 rounded-full bg-black/60 px-1.5 text-[10px] text-white">{p.versions.length - i}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
