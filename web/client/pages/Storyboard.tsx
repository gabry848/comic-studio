import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { api, get, storyImage, type Outdated, type OutdatedItem, type Story, type StoryView } from "../api";
import { ChatPanel } from "../components/ChatPanel";
import { confirmImpact } from "../components/Outdated";
import { Lightbox } from "../components/Lightbox";
import { PageSheet, PanelScript, PanelSketch, panelLabel, scenesLabel, storyPages, type Panel } from "../components/PageSheet";
import { SectionLayout } from "../components/Shell";
import { StoryImage } from "../components/StoryImage";
import { backLinkClass, DrawingEffect, HelpTip, Icon, ICON, Notice, OutdatedMark, OutdatedNote, OverlayActions, OverlayButton, PrimaryButton, SectionHeading, SectionLoading, SmallButton, useStory } from "../components/section";
import { cx, ErrorNote } from "../components/ui";

/**
 * Sezione Bozze e storyboard: le tavole impaginate con le bozze (thumbnail)
 * delle vignette al loro posto. Le bozze costano poco: si generano con un
 * clic; il resto (inquadrature, dialoghi, impaginazione) si chiede alla chat.
 */

const TITLE = "Bozze e storyboard";

/** Ci sono job in coda o in corso per la storia (le bozze non hanno uno stato per vignetta). */
const working = (v: StoryView) => v.jobs.queued + v.jobs.running > 0;

interface TemplateInfo {
  id: string;
  panels: number;
  description: string;
}

export function StoryboardPage() {
  const { pid, sid, panelId: routePanel } = useParams() as { pid: string; sid: string; panelId?: string };
  const [search, setSearch] = useSearchParams();
  const qc = useQueryClient();
  const story = useStory(sid, working);
  // vignette di cui ho chiesto la bozza: mostrano "sto disegnando" finché non arriva
  const [requested, setRequested] = useState<string[]>([]);
  const refresh = () => qc.invalidateQueries({ queryKey: ["story", sid] });
  const thumbs = useMutation({
    mutationFn: (body: { panelIds?: string[]; pages?: number[]; onlyMissing?: boolean }) => api<{ queued: string[] }>("POST", `/stories/${sid}/thumbnails`, body),
    onSuccess: (r) => (setRequested((old) => [...new Set([...old, ...r.queued])]), refresh()),
  });

  const s = story.data?.story;
  const panelId = routePanel ?? search.get("panel") ?? undefined;
  const selected = s?.panels.find((p) => p.id === panelId);
  const open = (id?: string) => setSearch(id ? { panel: id } : {});
  const chat = (
    <ChatPanel
      ctx={{ projectId: pid, storyId: sid, section: "storyboard", entityKind: selected ? "panel" : undefined, entityId: selected?.id }}
      variant="float"
      suggestions={
        selected
          ? ["Cambia l'inquadratura: ", "Rifai la bozza", "Cambia i dialoghi: ", "Sposta la vignetta "]
          : s?.panels.length
            ? ["Rivedi il ritmo dello storyboard", "Cambia l'impaginazione della tavola ", "Aggiungi una vignetta alla tavola "]
            : ["Scrivi la sceneggiatura", "A che punto è la storia?"]
      }
    />
  );

  if (!s || !story.data) return <SectionLoading title={TITLE} error={story.error} />;
  const active = working(story.data);
  const isDrawing = (p: Panel) => active && requested.includes(p.id) && !p.thumb;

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
          drawing={isDrawing(selected)}
          outdated={story.data.outdated.thumbs[selected.id]}
          pending={thumbs.isPending}
          onRedraw={() => thumbs.mutate({ panelIds: [selected.id], onlyMissing: false })}
          error={thumbs.error}
        />
      </SectionLayout>
    );
  }

  const pages = storyPages(s);
  const missing = s.panels.filter((p) => !p.thumb).length;

  return (
    <SectionLayout
      title={
        <span className="inline-flex items-center gap-2">
          {TITLE}
          <HelpTip>Le bozze sono schizzi veloci ed economici: servono a controllare inquadrature e ritmo prima della produzione. Tocca una vignetta per vederne la sceneggiatura.</HelpTip>
        </span>
      }
      actions={
        s.panels.length > 0 && (
          <PrimaryButton disabled={!missing || thumbs.isPending} onClick={() => thumbs.mutate({ onlyMissing: true })}>
            {thumbs.isPending ? "Metto in coda…" : missing ? `Genera le bozze (${missing})` : "Bozze complete"}
          </PrimaryButton>
        )
      }
      chat={chat}
    >
      {s.panels.length === 0 ? (
        <Notice title="Prima serve la sceneggiatura">
          Lo storyboard nasce dalle vignette della sceneggiatura. Scrivila nella sezione{" "}
          <Link to={`/p/${pid}/s/${sid}/plot`} className="text-accent hover:underline">
            Trama
          </Link>
          , poi qui vedi le tavole impaginate con le bozze.
        </Notice>
      ) : (
        <>
          <ErrorNote error={thumbs.error} />
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 xl:grid-cols-3">
            {pages.map((pg) => (
              <PageCard
                key={pg.number}
                s={s}
                storyId={sid}
                pg={pg}
                isDrawing={isDrawing}
                outdated={story.data.outdated.thumbs}
                onOpen={open}
                onRedraw={(p) => thumbs.mutate({ panelIds: [p.id], onlyMissing: false })}
                busy={thumbs.isPending}
              />
            ))}
          </div>
        </>
      )}
    </SectionLayout>
  );
}

function PageCard({
  s,
  storyId,
  pg,
  isDrawing,
  outdated,
  onOpen,
  onRedraw,
  busy,
}: {
  s: Story;
  storyId: string;
  pg: ReturnType<typeof storyPages>[number];
  isDrawing: (p: Panel) => boolean;
  outdated: Outdated["thumbs"];
  onOpen: (id: string) => void;
  onRedraw: (p: Panel) => void;
  busy: boolean;
}) {
  const qc = useQueryClient();
  const templates = useQuery({ queryKey: ["layout-templates"], queryFn: () => get<TemplateInfo[]>("/layout/templates"), staleTime: Infinity });
  const choices = templates.data?.filter((t) => t.panels === pg.panels.length) ?? [];
  const current = choices.findIndex((t) => t.id === pg.page?.templateId);
  const next = choices.length > 1 ? choices[(current + 1) % choices.length] : undefined;
  const layout = useMutation({
    mutationFn: (templateId?: string) => api("POST", `/stories/${storyId}/layout`, { page: pg.number, templateId }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["story", storyId] }),
  });
  const unplaced = pg.panels.some((p) => !pg.page?.slots[p.id]);

  return (
    <section>
      <SectionHeading
        title={`Tavola ${pg.number}`}
        hint={[`${pg.panels.length} ${pg.panels.length === 1 ? "vignetta" : "vignette"}`, scenesLabel(s, pg.panels)].filter(Boolean).join(" · ")}
      >
        {unplaced && pg.page ? (
          <SmallButton disabled={layout.isPending} onClick={() => layout.mutate(undefined)}>
            Impagina
          </SmallButton>
        ) : (
          next && (
            <SmallButton
              disabled={layout.isPending}
              title={`Prova «${next.description}»`}
              onClick={async () =>
                (await confirmImpact(storyId, { type: "layout", page: pg.number, templateId: next.id }, { title: "Cambiare impaginazione?", confirmLabel: "Cambia impaginazione" })) && layout.mutate(next.id)
              }
            >
              Altra impaginazione
            </SmallButton>
          )
        )}
      </SectionHeading>
      <PageSheet
        format={s.pageFormat}
        page={pg.page}
        panels={pg.panels}
        renderPanel={(p) => (
          <div className="group relative size-full bg-zinc-50 ring-1 ring-zinc-800/80">
            <button type="button" onClick={() => onOpen(p.id)} aria-label={`Apri ${panelLabel(p)}`} className="block size-full transition hover:brightness-95">
              {p.thumb ? (
                <StoryImage storyId={storyId} file={p.thumb.file} max={500} alt={panelLabel(p)} className={cx("size-full object-cover", isDrawing(p) && "opacity-40")} />
              ) : (
                <PanelSketch p={p} />
              )}
            </button>
            {isDrawing(p) && <DrawingEffect hasImage={Boolean(p.thumb)} label="Bozza…" />}
            {p.thumb && !isDrawing(p) && outdated[p.id] && (
              <span className="absolute top-1.5 left-1.5">
                <OutdatedMark item={outdated[p.id]} compact />
              </span>
            )}
            {p.thumb && !isDrawing(p) && (
              <OverlayActions>
                <OverlayButton label="Rifai la bozza" disabled={busy} onClick={() => onRedraw(p)}>
                  <Icon d={ICON.redraw} />
                </OverlayButton>
              </OverlayActions>
            )}
          </div>
        )}
      />
      <ErrorNote error={layout.error} />
    </section>
  );
}

function PanelDetail({ s, p, drawing, outdated, pending, onRedraw, error }: { s: Story; p: Panel; drawing: boolean; outdated?: OutdatedItem; pending: boolean; onRedraw: () => void; error: unknown }) {
  const [zoom, setZoom] = useState<{ src: string; label: string }>();
  const page = s.pages.find((pg) => pg.number === p.page);
  const slot = page?.slots[p.id];
  return (
    <div className="grid gap-8 md:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <div>
        <div
          className="group relative overflow-hidden rounded-2xl bg-zinc-100 ring-1 ring-zinc-200 dark:bg-zinc-800 dark:ring-zinc-800"
          style={{ aspectRatio: slot ? `${slot.w} / ${slot.h}` : "4 / 3" }}
        >
          <button
            type="button"
            disabled={!p.thumb}
            onClick={() => p.thumb && setZoom({ src: storyImage(s.id, p.thumb.file, 2048), label: `${panelLabel(p)} · bozza` })}
            className="block size-full"
          >
            {p.thumb ? (
              <StoryImage storyId={s.id} file={p.thumb.file} max={1000} alt={panelLabel(p)} className={cx("size-full object-cover", drawing && "opacity-40 blur-[1px]")} />
            ) : (
              <span className="flex size-full items-center justify-center px-6 text-center text-sm text-zinc-400">{drawing ? "" : "Ancora nessuna bozza"}</span>
            )}
          </button>
          {drawing && <DrawingEffect hasImage={Boolean(p.thumb)} label="Disegno la bozza…" />}
          {!drawing && (
            <OverlayActions>
              <OverlayButton label={p.thumb ? "Rifai la bozza" : "Disegna la bozza"} disabled={pending} onClick={onRedraw}>
                <Icon d={ICON.redraw} />
              </OverlayButton>
            </OverlayActions>
          )}
        </div>
        <ErrorNote error={error} />
      </div>

      <aside className="space-y-5 text-sm">
        <div className="space-y-2">
          {scenesLabel(s, [p]) && <p className="text-xs font-medium text-accent">{scenesLabel(s, [p])}</p>}
          <p className="text-xs tracking-wide text-zinc-400 uppercase">{p.shot || "Inquadratura non indicata"}</p>
          <p className="text-base leading-relaxed">{p.description}</p>
          {p.beat && <p className="leading-relaxed text-zinc-600 dark:text-zinc-400">Il senso: {p.beat}</p>}
          {(p.mood || p.lighting) && <p className="leading-relaxed text-zinc-600 italic dark:text-zinc-400">{[p.mood, p.lighting].filter(Boolean).join(" · ")}</p>}
        </div>
        {!drawing && <OutdatedNote item={outdated} what="La bozza" hint="Resta com'è finché non la rifai: usa «Rifai la bozza» sull'immagine." accept={{ storyId: s.id, kind: "thumb", id: p.id }} />}
        <PanelScript s={s} p={p} />
        {zoom && <Lightbox {...zoom} onClose={() => setZoom(undefined)} />}
      </aside>
    </div>
  );
}
