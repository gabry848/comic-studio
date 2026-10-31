import { ModelContext, ThemeProvider, useCallTool, useHostContext, useSendFollowUp, useToolContext } from "mcp-use/react";
import { useState } from "react";
import {
  Button,
  ErrorBox,
  Lightbox,
  Loading,
  Shell,
  StatusBadge,
  StoryImage,
  useStory,
  type ViewStory,
} from "../../src/ui/common.js";
import "../../src/ui/comic.css";

type Asset = ViewStory["characters"][number] | ViewStory["locations"][number];

const BUSY = new Set(["queued", "generating"]);

function AssetCard(props: {
  storyId: string;
  kind: "character" | "location";
  asset: Asset;
  onApprove: (imageId: string) => void;
  onMore: () => void;
  onZoom: (file: string, caption: string) => void;
  busy: boolean;
}) {
  const a = props.asset;
  const role = "role" in a ? a.role : undefined;
  return (
    <article className="flex flex-col gap-2 rounded-xl border-2 border-stone-900 bg-white p-3 dark:border-stone-600 dark:bg-stone-900">
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="comic-title m-0 text-lg leading-tight">{a.name}</h3>
          {role && <div className="text-[11px] tracking-wide text-stone-500 uppercase">{role}</div>}
        </div>
        <StatusBadge status={a.status} />
      </header>
      <p className="m-0 line-clamp-3 text-[12px] leading-snug text-stone-600 dark:text-stone-400" title={a.visual}>
        {a.visual}
      </p>
      {a.error && <ErrorBox message={a.error} />}
      {a.candidates.length > 0 ? (
        <div className={`grid gap-2 ${a.candidates.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
          {a.candidates.map((c, i) => {
            const approved = a.approvedId === c.id;
            return (
              <figure key={c.id} className={`m-0 overflow-hidden rounded-lg border-2 ${approved ? "border-emerald-500 ring-2 ring-emerald-300" : "border-stone-300 dark:border-stone-700"}`}>
                <StoryImage
                  storyId={props.storyId}
                  file={c.file}
                  maxSide={640}
                  className="aspect-[3/2] w-full object-cover"
                  onClick={() => props.onZoom(c.file, `${a.name} · proposta ${i + 1}`)}
                />
                <figcaption className="flex items-center justify-between gap-1 bg-stone-50 px-2 py-1 dark:bg-stone-800">
                  <span className="text-[11px] text-stone-500">#{i + 1}</span>
                  {approved ? (
                    <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">Approvata ✓</span>
                  ) : (
                    <Button small variant="primary" disabled={props.busy} onClick={() => props.onApprove(c.id)}>
                      Approva
                    </Button>
                  )}
                </figcaption>
              </figure>
            );
          })}
        </div>
      ) : BUSY.has(a.status) ? (
        <div className="halftone flex aspect-[3/2] items-center justify-center rounded-lg border-2 border-dashed border-stone-400 text-sm text-stone-500">
          Il character designer sta disegnando…
        </div>
      ) : (
        <div className="flex aspect-[3/2] items-center justify-center rounded-lg border-2 border-dashed border-stone-300 text-sm text-stone-400">
          Nessuna immagine
        </div>
      )}
      <div className="flex justify-end">
        <Button small disabled={props.busy || BUSY.has(a.status)} onClick={props.onMore}>
          {a.candidates.length ? "Altre proposte" : "Genera"}
        </Button>
      </div>
    </article>
  );
}

export default function CastBoard() {
  const ctx = useToolContext<"show_cast">();
  const storyId = ctx.status === "ready" ? ctx.toolOutput.storyId : ctx.toolInput?.storyId;
  const { story, error, refresh } = useStory(storyId, (s) =>
    [...s.characters, ...s.locations].some((a) => BUSY.has(a.status)),
  );
  const approve = useCallTool("design_approve");
  const generate = useCallTool("design_generate");
  const followUp = useSendFollowUp();
  const { hostCapabilities } = useHostContext();
  const [zoom, setZoom] = useState<{ file: string; caption: string } | null>(null);
  const [actionError, setActionError] = useState<string | undefined>();

  if (ctx.status === "error") return <ErrorBox message={ctx.error.message} />;
  if (!storyId) return <Loading label="Apro il cast…" />;

  const run = async (fn: () => Promise<unknown>) => {
    setActionError(undefined);
    try {
      await fn();
    } catch (e) {
      setActionError((e as Error).message);
    }
    await refresh();
  };

  const mains = story?.characters.filter((c) => c.role !== "extra") ?? [];
  const pending = [...mains, ...(story?.locations ?? [])].filter((a) => !a.approvedId);
  const allApproved = story && pending.length === 0 && mains.length > 0;

  return (
    <ThemeProvider>
      <Shell
        kicker="Reparto design · model sheet"
        title={story?.title ?? "Cast"}
        right={
          story && (
            <div className="text-right text-[12px] text-stone-600 dark:text-stone-400">
              {story.style ? <div>Stile: {story.style.name}</div> : null}
              <div>{pending.length ? `${pending.length} da approvare` : "Tutto approvato ✓"}</div>
            </div>
          )
        }
      >
        {story && (
          <ModelContext
            content={`Cast: ${story.characters.map((c) => `${c.name} [${c.approvedId ? "approvato" : c.status}]`).join(", ")}. Luoghi: ${story.locations.map((l) => `${l.name} [${l.approvedId ? "approvato" : l.status}]`).join(", ")}.`}
          />
        )}
        {(error || actionError) && <ErrorBox message={(error || actionError)!} />}
        {!story ? (
          <Loading label="Carico il cast…" />
        ) : (
          <div className="flex flex-col gap-4">
            <section>
              <h2 className="comic-title m-0 mb-2 text-lg">Personaggi</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {story.characters
                  .filter((c) => c.role !== "extra")
                  .map((c) => (
                    <AssetCard
                      key={c.id}
                      storyId={story.id}
                      kind="character"
                      asset={c}
                      busy={approve.isPending || generate.isPending}
                      onZoom={(file, caption) => setZoom({ file, caption })}
                      onApprove={(imageId) => void run(() => approve.callTool({ storyId: story.id, kind: "character", id: c.id, imageId }))}
                      onMore={() => void run(() => generate.callTool({ storyId: story.id, characterIds: [c.id], locationIds: [], variants: 2 }))}
                    />
                  ))}
              </div>
            </section>
            {story.locations.length > 0 && (
              <section>
                <h2 className="comic-title m-0 mb-2 text-lg">Luoghi</h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {story.locations.map((l) => (
                    <AssetCard
                      key={l.id}
                      storyId={story.id}
                      kind="location"
                      asset={l}
                      busy={approve.isPending || generate.isPending}
                      onZoom={(file, caption) => setZoom({ file, caption })}
                      onApprove={(imageId) => void run(() => approve.callTool({ storyId: story.id, kind: "location", id: l.id, imageId }))}
                      onMore={() => void run(() => generate.callTool({ storyId: story.id, characterIds: [], locationIds: [l.id], variants: 1 }))}
                    />
                  ))}
                </div>
              </section>
            )}
            {allApproved && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-emerald-600 bg-emerald-50 p-3 dark:bg-emerald-950/50">
                <span className="text-sm font-bold">Cast e luoghi approvati.</span>
                <Button
                  variant="primary"
                  disabled={hostCapabilities?.message === undefined}
                  onClick={() => void followUp({ prompt: "Ho approvato cast e luoghi: procedi con lo storyboard (thumbnail)." }).catch(() => undefined)}
                >
                  Avanti: storyboard →
                </Button>
              </div>
            )}
          </div>
        )}
        {zoom && story && <Lightbox storyId={story.id} file={zoom.file} caption={zoom.caption} onClose={() => setZoom(null)} />}
      </Shell>
    </ThemeProvider>
  );
}
