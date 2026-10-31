import { ModelContext, ThemeProvider, useCallTool, useHostContext, useSendFollowUp, useToolContext } from "mcp-use/react";
import { useEffect, useState } from "react";
import {
  Button,
  ErrorBox,
  Lightbox,
  Loading,
  Shell,
  StatusBadge,
  StoryImage,
  useStory,
  type ViewPanel,
  type ViewStory,
} from "../../src/ui/common.js";
import "../../src/ui/comic.css";

const ACTIVE = new Set(["queued", "generating"]);

const RING: Record<string, string> = {
  queued: "ring-2 ring-sky-400",
  generating: "ring-4 ring-amber-400 animate-pulse",
  review: "ring-2 ring-violet-400",
  approved: "",
  failed: "ring-4 ring-red-500",
  draft: "",
};

function PageCanvas(props: {
  story: ViewStory;
  page: ViewStory["pages"][number];
  selected?: string;
  onSelect: (p: ViewPanel) => void;
}) {
  const { story, page } = props;
  const fmt = story.pageFormat;
  return (
    <div
      className="relative w-full overflow-hidden rounded-md border-2 border-stone-900 bg-white shadow-[5px_5px_0_0_#1c1917] dark:border-stone-500 dark:shadow-[5px_5px_0_0_#facc15]"
      style={{ aspectRatio: `${fmt.width} / ${fmt.height}` }}
    >
      {page.useSheet && page.sheet ? (
        <StoryImage storyId={story.id} file={page.sheet} maxSide={1200} className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        page.panels.map((p) => {
          if (!p.slot) return null;
          const file = p.image ?? p.thumb;
          return (
            <button
              type="button"
              key={p.id}
              onClick={() => props.onSelect(p)}
              className={`group absolute overflow-hidden border-[3px] border-stone-900 bg-stone-100 p-0 text-left ${RING[p.status] ?? ""} ${
                props.selected === p.id ? "outline-4 outline-offset-2 outline-yellow-400" : ""
              }`}
              style={{
                left: `${(p.slot.x / fmt.width) * 100}%`,
                top: `${(p.slot.y / fmt.height) * 100}%`,
                width: `${(p.slot.w / fmt.width) * 100}%`,
                height: `${(p.slot.h / fmt.height) * 100}%`,
              }}
              title={p.description}
            >
              {file ? (
                <StoryImage storyId={story.id} file={file} maxSide={512} className={`h-full w-full object-cover ${p.image ? "" : "opacity-70 grayscale"}`} />
              ) : (
                <div className="halftone h-full w-full p-1.5 text-[10px] leading-tight text-stone-600">
                  <b>{p.shot || p.size}</b> — {p.description}
                </div>
              )}
              <span className="absolute top-1 left-1 rounded bg-stone-900/80 px-1 text-[10px] font-bold text-white">
                {page.number}.{p.index}
              </span>
              {p.status !== "draft" && (
                <span className="absolute right-1 bottom-1">
                  <StatusBadge status={p.status} />
                </span>
              )}
              {!p.image && p.thumb && (
                <span className="absolute bottom-1 left-1 rounded bg-white/80 px-1 text-[9px] text-stone-700">bozza</span>
              )}
            </button>
          );
        })
      )}
    </div>
  );
}

function PanelDetail(props: {
  story: ViewStory;
  panel: ViewPanel;
  pageNumber: number;
  onClose: () => void;
  onChanged: () => void;
  onZoom: (file: string) => void;
}) {
  const { story, panel } = props;
  const regenerate = useCallTool("panel_regenerate");
  const review = useCallTool("panel_review");
  const update = useCallTool("panel_update");
  const [fix, setFix] = useState("");
  const [err, setErr] = useState<string | undefined>();
  const names = Object.fromEntries(story.characters.map((c) => [c.id, c.name]));
  const busy = regenerate.isPending || review.isPending || update.isPending || ACTIVE.has(panel.status);

  const run = async (fn: () => Promise<unknown>) => {
    setErr(undefined);
    try {
      await fn();
    } catch (e) {
      setErr((e as Error).message);
    }
    props.onChanged();
  };

  return (
    <aside className="flex flex-col gap-2 rounded-xl border-2 border-stone-900 bg-white p-3 text-sm dark:border-stone-600 dark:bg-stone-900">
      <header className="flex items-center justify-between gap-2">
        <h3 className="comic-title m-0 text-lg">
          Vignetta {props.pageNumber}.{panel.index} <span className="text-sm text-stone-500">· {panel.size}</span>
        </h3>
        <div className="flex items-center gap-2">
          <StatusBadge status={panel.status} />
          <button type="button" className="text-lg leading-none" onClick={props.onClose} aria-label="Chiudi">
            ×
          </button>
        </div>
      </header>
      {(panel.image ?? panel.thumb) && (
        <StoryImage
          storyId={story.id}
          file={panel.image ?? panel.thumb}
          maxSide={900}
          className="max-h-[320px] w-full rounded-lg border border-stone-300 object-contain"
          onClick={() => props.onZoom((panel.image ?? panel.thumb)!)}
        />
      )}
      <div className="text-[12px] text-stone-500">{panel.shot}</div>
      <p className="m-0 leading-snug">{panel.description}</p>
      {panel.characters.length > 0 && (
        <div className="text-[12px]">
          <b>In scena:</b> {panel.characters.map((c) => names[c] ?? c).join(", ")}
        </div>
      )}
      {panel.balloons.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[12px]">
          {panel.balloons.map((b, i) => (
            <li key={i} className="rounded bg-stone-100 px-2 py-1 dark:bg-stone-800">
              <b>{b.type === "caption" ? "Didascalia" : b.type === "sfx" ? "SFX" : (b.speakerId && names[b.speakerId]) || b.type}:</b> {b.text}
            </li>
          ))}
        </ul>
      )}
      {panel.qa && (
        <div className={`rounded border-l-4 p-2 text-[12px] ${panel.qa.ok ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40" : "border-red-500 bg-red-50 dark:bg-red-950/40"}`}>
          <b>QA (controllo {panel.qa.attempt}):</b> {panel.qa.notes}
        </div>
      )}
      {panel.error && <ErrorBox message={panel.error} />}
      {err && <ErrorBox message={err} />}
      {panel.versions.length > 1 && (
        <div>
          <div className="mb-1 text-[12px] font-bold">Versioni</div>
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {panel.versions.map((v, i) => (
              <button
                type="button"
                key={v.id}
                title={`Versione ${i + 1} · $${v.costUsd.toFixed(3)}`}
                onClick={() => void run(() => update.callTool({ storyId: story.id, panelId: panel.id, selectedVersionId: v.id }))}
                className={`shrink-0 overflow-hidden rounded border-2 p-0 ${panel.selectedVersionId === v.id ? "border-yellow-400" : "border-stone-300"}`}
              >
                <StoryImage storyId={story.id} file={v.file} maxSide={256} className="h-14 w-20 object-cover" />
              </button>
            ))}
          </div>
        </div>
      )}
      <textarea
        className="min-h-[48px] w-full resize-y rounded-lg border border-stone-400 bg-white p-2 text-[13px] dark:bg-stone-950"
        placeholder="Cosa correggere? (es. 'Lia deve guardare verso il mare, giacca rossa')"
        value={fix}
        onChange={(e) => setFix(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await regenerate.callTool({ storyId: story.id, panelId: panel.id, fix: fix || undefined });
              setFix("");
            })
          }
        >
          {panel.image ? "Rigenera" : "Genera"}
        </Button>
        {panel.image && panel.status !== "approved" && (
          <Button
            disabled={busy}
            onClick={() => void run(() => review.callTool({ storyId: story.id, panelId: panel.id, ok: true, notes: "Approvata dall'utente", autoFix: false }))}
          >
            Approva
          </Button>
        )}
      </div>
    </aside>
  );
}

export default function Storyboard() {
  const ctx = useToolContext<"show_storyboard">();
  const storyId = ctx.status === "ready" ? ctx.toolOutput.storyId : ctx.toolInput?.storyId;
  const initialPage = ctx.status === "ready" ? ctx.toolOutput.page : undefined;
  const { story, error, refresh } = useStory(storyId, (s) => s.production.jobs.queued + s.production.jobs.running > 0 || s.production.queued + s.production.generating > 0);
  const thumbs = useCallTool("thumbnails_generate");
  const produce = useCallTool("production_start");
  const cancel = useCallTool("production_cancel");
  const followUp = useSendFollowUp();
  const { hostCapabilities } = useHostContext();
  const [pageNo, setPageNo] = useState<number | undefined>(initialPage);
  const [selected, setSelected] = useState<string | undefined>();
  const [zoom, setZoom] = useState<string | null>(null);
  const [err, setErr] = useState<string | undefined>();

  useEffect(() => {
    if (story && pageNo === undefined && story.pages[0]) setPageNo(story.pages[0].number);
  }, [story, pageNo]);

  if (ctx.status === "error") return <ErrorBox message={ctx.error.message} />;
  if (!story) return error ? <ErrorBox message={error} /> : <Loading label="Carico le tavole…" />;

  const page = story.pages.find((p) => p.number === pageNo) ?? story.pages[0];
  const panel = page?.panels.find((p) => p.id === selected);
  const prod = story.production;
  const total = prod.panels || 1;
  const pct = (n: number) => `${(n / total) * 100}%`;
  const running = prod.jobs.queued + prod.jobs.running > 0;
  const allThumbs = story.pages.every((pg) => pg.panels.every((p) => p.thumb || p.image));

  const run = async (fn: () => Promise<unknown>) => {
    setErr(undefined);
    try {
      await fn();
    } catch (e) {
      setErr((e as Error).message);
    }
    await refresh();
  };

  return (
    <ThemeProvider>
      <Shell
        kicker={`Storyboard e produzione · fase ${story.phase}`}
        title={story.title}
        right={
          <div className="flex flex-wrap gap-2">
            {!allThumbs && (
              <Button small disabled={thumbs.isPending || running} onClick={() => void run(() => thumbs.callTool({ storyId: story.id, onlyMissing: true }))}>
                Thumbnail
              </Button>
            )}
            {running ? (
              <Button small variant="danger" disabled={cancel.isPending} onClick={() => void run(() => cancel.callTool({ storyId: story.id }))}>
                Ferma
              </Button>
            ) : (
              <Button small variant="primary" disabled={produce.isPending} onClick={() => void run(() => produce.callTool({ storyId: story.id, onlyMissing: true }))}>
                {prod.draft + prod.failed > 0 ? "Avvia produzione" : "Completa mancanti"}
              </Button>
            )}
          </div>
        }
      >
        <ModelContext
          content={`Storyboard: tavola ${page?.number ?? "-"} visibile${panel ? `, vignetta ${panel.id} aperta` : ""}. Vignette: ${prod.approved} approvate, ${prod.review} da rivedere, ${prod.queued + prod.generating} in lavorazione, ${prod.failed} con errore.`}
        />
        {(error || err) && <ErrorBox message={(error || err)!} />}
        <div className="mb-3">
          <div className="flex h-3 overflow-hidden rounded-full border-2 border-stone-900 bg-stone-100 dark:border-stone-500 dark:bg-stone-800">
            <div className="bg-emerald-500" style={{ width: pct(prod.approved) }} title="approvate" />
            <div className="bg-violet-400" style={{ width: pct(prod.review) }} title="da rivedere" />
            <div className="animate-pulse bg-amber-400" style={{ width: pct(prod.generating) }} title="in generazione" />
            <div className="bg-sky-300" style={{ width: pct(prod.queued) }} title="in coda" />
            <div className="bg-red-500" style={{ width: pct(prod.failed) }} title="errori" />
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-stone-600 dark:text-stone-400">
            <span>{prod.panels} vignette</span>
            <span>✓ {prod.approved}</span>
            <span>da rivedere {prod.review}</span>
            <span>in lavoro {prod.queued + prod.generating}</span>
            {prod.failed > 0 && <span className="text-red-600">errori {prod.failed}</span>}
            <span>costo sessione ${prod.jobs.costUsd.toFixed(2)}</span>
          </div>
        </div>
        {prod.jobs.recentErrors.length > 0 && (
          <details className="mb-3 rounded-lg border-2 border-red-600 bg-red-50 p-2 text-[12px] dark:bg-red-950/40">
            <summary className="cursor-pointer font-bold text-red-700 dark:text-red-300">
              {prod.jobs.failed} lavori falliti in questa sessione
            </summary>
            <ul className="m-0 mt-1 pl-4">
              {prod.jobs.recentErrors.map((e, i) => (
                <li key={i}>
                  {e.kind} {e.targetId}: {e.error}
                </li>
              ))}
            </ul>
          </details>
        )}
        {story.pages.length > 1 && (
          <nav className="mb-3 flex gap-1 overflow-x-auto pb-1">
            {story.pages.map((pg) => {
              const done = pg.panels.filter((p) => p.status === "approved").length;
              return (
                <button
                  type="button"
                  key={pg.number}
                  onClick={() => {
                    setPageNo(pg.number);
                    setSelected(undefined);
                  }}
                  className={`shrink-0 rounded-lg border-2 px-2.5 py-1 text-xs font-bold ${pg.number === page?.number ? "border-stone-900 bg-yellow-300 text-stone-900" : "border-stone-300 bg-white dark:border-stone-600 dark:bg-stone-900"}`}
                >
                  T{pg.number} <span className="font-normal text-stone-500">{done}/{pg.panels.length}</span>
                </button>
              );
            })}
          </nav>
        )}
        {page ? (
          <div className={`grid gap-4 ${panel ? "md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" : ""}`}>
            <div className={panel ? "" : "mx-auto w-full max-w-[520px]"}>
              <PageCanvas story={story} page={page} selected={selected} onSelect={(p) => setSelected(p.id === selected ? undefined : p.id)} />
              <div className="mt-2 text-center text-[11px] text-stone-500">
                Tavola {page.number} · template {page.templateId ?? "auto"} · tocca una vignetta per i dettagli
              </div>
            </div>
            {panel && (
              <PanelDetail
                story={story}
                panel={panel}
                pageNumber={page.number}
                onClose={() => setSelected(undefined)}
                onChanged={() => void refresh()}
                onZoom={(f) => setZoom(f)}
              />
            )}
          </div>
        ) : (
          <p className="text-sm">Nessuna tavola: la sceneggiatura non è ancora stata salvata.</p>
        )}
        {!running && prod.panels > 0 && prod.approved === prod.panels && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-emerald-600 bg-emerald-50 p-3 dark:bg-emerald-950/50">
            <span className="text-sm font-bold">Tutte le vignette sono approvate.</span>
            <Button
              variant="primary"
              disabled={hostCapabilities?.message === undefined}
              onClick={() => void followUp({ prompt: "Tutte le vignette sono approvate: componi le tavole con il lettering e apri il lettore." }).catch(() => undefined)}
            >
              Lettering e lettura →
            </Button>
          </div>
        )}
        {zoom && <Lightbox storyId={story.id} file={zoom} onClose={() => setZoom(null)} />}
      </Shell>
    </ThemeProvider>
  );
}
