import { ModelContext, ThemeProvider, useCallTool, useDisplayMode, useToolContext } from "mcp-use/react";
import { useEffect, useState } from "react";
import { Button, ErrorBox, Loading, Shell, StoryImage, useStory } from "../../src/ui/common.js";
import "../../src/ui/comic.css";

export default function Reader() {
  const ctx = useToolContext<"show_reader">();
  const storyId = ctx.status === "ready" ? ctx.toolOutput.storyId : ctx.toolInput?.storyId;
  const startPage = ctx.status === "ready" ? ctx.toolOutput.page : undefined;
  const { story, error, refresh } = useStory(storyId);
  const render = useCallTool("pages_render");
  const exporter = useCallTool("story_export");
  const { displayMode, availableDisplayModes, requestDisplayMode } = useDisplayMode();
  const [idx, setIdx] = useState(0);
  const [msg, setMsg] = useState<string | undefined>();
  const [err, setErr] = useState<string | undefined>();

  useEffect(() => {
    if (story && startPage) {
      const i = story.pages.findIndex((p) => p.number === startPage);
      if (i >= 0) setIdx(i);
    }
  }, [story, startPage]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!story) return;
      if (e.key === "ArrowRight") setIdx((i) => Math.min(story.pages.length - 1, i + 1));
      if (e.key === "ArrowLeft") setIdx((i) => Math.max(0, i - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [story]);

  if (ctx.status === "error") return <ErrorBox message={ctx.error.message} />;
  if (!story) return error ? <ErrorBox message={error} /> : <Loading label="Apro il fumetto…" />;

  const pages = story.pages;
  const page = pages[idx];
  const notRendered = pages.filter((p) => !p.rendered).length;
  const full = displayMode === "fullscreen";

  const run = async (fn: () => Promise<{ content?: unknown }>, done: string) => {
    setErr(undefined);
    setMsg(undefined);
    try {
      const r = await fn();
      const text = Array.isArray(r.content) ? (r.content as { type: string; text?: string }[]).find((c) => c.type === "text")?.text : undefined;
      setMsg(text ?? done);
    } catch (e) {
      setErr((e as Error).message);
    }
    await refresh();
  };

  return (
    <ThemeProvider>
      <Shell
        kicker="Lettore"
        title={story.title}
        right={
          <div className="flex flex-wrap gap-2">
            <Button small disabled={render.isPending} onClick={() => void run(() => render.callTool({ storyId: story.id, lettering: true }), "Tavole composte")}>
              {render.isPending ? "Compongo…" : notRendered ? "Componi tavole" : "Ricomponi"}
            </Button>
            <Button small variant="primary" disabled={exporter.isPending} onClick={() => void run(() => exporter.callTool({ storyId: story.id, format: "pdf", cover: true }), "PDF esportato")}>
              PDF
            </Button>
            <Button small disabled={exporter.isPending} onClick={() => void run(() => exporter.callTool({ storyId: story.id, format: "cbz", cover: false }), "CBZ esportato")}>
              CBZ
            </Button>
            {availableDisplayModes.includes("fullscreen") && (
              <Button small onClick={() => void requestDisplayMode({ mode: full ? "inline" : "fullscreen" })}>
                {full ? "Riduci" : "Schermo intero"}
              </Button>
            )}
          </div>
        }
      >
        <ModelContext content={`Lettore: l'utente sta leggendo la tavola ${page?.number ?? "-"} di ${pages.length}.`} />
        {(error || err) && <ErrorBox message={(error || err)!} />}
        {msg && <div className="mb-2 rounded-lg border-2 border-emerald-600 bg-emerald-50 p-2 text-[12px] break-all dark:bg-emerald-950/40">{msg}</div>}
        {!page ? (
          <p className="text-sm">Nessuna tavola.</p>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <div className="relative w-full" style={{ maxWidth: full ? 900 : 560 }}>
              {page.rendered ? (
                <StoryImage
                  key={`${page.rendered}|${page.renderedAt}`}
                  storyId={story.id}
                  file={page.rendered}
                  version={page.renderedAt}
                  maxSide={full ? 2000 : 1400}
                  className="w-full rounded border-2 border-stone-900 shadow-[6px_6px_0_0_#1c1917] dark:shadow-[6px_6px_0_0_#facc15]"
                />
              ) : (
                <div
                  className="halftone flex w-full items-center justify-center rounded border-2 border-dashed border-stone-400 text-sm text-stone-500"
                  style={{ aspectRatio: `${story.pageFormat.width} / ${story.pageFormat.height}` }}
                >
                  Tavola non ancora composta: premi “Componi tavole”.
                </div>
              )}
              {idx > 0 && (
                <button type="button" aria-label="Tavola precedente" onClick={() => setIdx(idx - 1)} className="absolute inset-y-0 left-0 w-1/4 cursor-w-resize bg-transparent" />
              )}
              {idx < pages.length - 1 && (
                <button type="button" aria-label="Tavola successiva" onClick={() => setIdx(idx + 1)} className="absolute inset-y-0 right-0 w-1/4 cursor-e-resize bg-transparent" />
              )}
            </div>
            <div className="flex items-center gap-3">
              <Button small disabled={idx === 0} onClick={() => setIdx(idx - 1)}>
                ←
              </Button>
              <span className="comic-title text-lg tabular-nums">
                {idx + 1} / {pages.length}
              </span>
              <Button small disabled={idx >= pages.length - 1} onClick={() => setIdx(idx + 1)}>
                →
              </Button>
            </div>
            {pages.length > 1 && (
              <div className="flex w-full gap-2 overflow-x-auto pb-1">
                {pages.map((p, i) => (
                  <button
                    type="button"
                    key={p.number}
                    onClick={() => setIdx(i)}
                    className={`shrink-0 overflow-hidden rounded border-2 p-0 ${i === idx ? "border-yellow-400" : "border-stone-300 dark:border-stone-700"}`}
                  >
                    {p.rendered ? (
                      <StoryImage storyId={story.id} file={p.rendered} version={p.renderedAt} maxSide={200} className="h-24 w-auto" />
                    ) : (
                      <div className="flex h-24 w-16 items-center justify-center text-xs text-stone-400">{p.number}</div>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </Shell>
    </ThemeProvider>
  );
}
