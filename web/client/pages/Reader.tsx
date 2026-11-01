import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { api, coverOf, storyImage, type StoryView } from "../api";
import { ChatPanel } from "../components/ChatPanel";
import { Lightbox } from "../components/Lightbox";
import { SectionLayout } from "../components/Shell";
import { StoryImage } from "../components/StoryImage";
import { busy, cardClass, DrawingEffect, Icon, ICON, Notice, PrimaryButton, SectionHeading, SectionLoading, SmallButton, useStory } from "../components/section";
import { cx, ErrorNote } from "../components/ui";

/**
 * Sezione Lettura ed export: la copertina e le tavole composte, lette una alla
 * volta come in un albo (frecce della tastiera, nel verso di lettura della
 * storia), poi PDF e CBZ da scaricare. La copertina si disegna con la chat.
 */

const TITLE = "Lettura ed export";

/** File esportato elencato dal server (cartella exports/ della storia). */
interface ExportFile {
  file: string;
  bytes: number;
  at: string;
}

type ReaderView = StoryView & { exports?: ExportFile[] };

/** Una "pagina" del lettore: la copertina o una tavola composta. */
export interface Leaf {
  key: string;
  file: string;
  label: string;
  /** Le tavole si ricompongono nello stesso file: la data della composizione cambia l'URL (vedi storyImage) */
  version?: string;
}

/** Le pagine dell'albo in ordine: la copertina (se c'è), poi le tavole composte. */
export function readerLeaves(s: StoryView["story"]): Leaf[] {
  const cover = coverOf(s.cover);
  return [
    ...(cover ? [{ key: "cover", file: cover.file, label: "Copertina" }] : []),
    ...s.pages.filter((p) => p.rendered).map((p) => ({ key: `p${p.number}`, file: p.rendered!, label: `Tavola ${p.number}`, version: p.renderedAt })),
  ];
}

const downloadUrl = (sid: string, file: string) => `/api/stories/${sid}/download?file=${encodeURIComponent(file)}`;
const sizeLabel = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

export function ReaderPage() {
  const { pid, sid } = useParams() as { pid: string; sid: string };
  const qc = useQueryClient();
  const story = useStory(sid, (v) => busy(v.story.cover.status));
  const refresh = () => qc.invalidateQueries({ queryKey: ["story", sid] });
  const chat = (
    <ChatPanel
      ctx={{ projectId: pid, storyId: sid, section: "reader" }}
      variant="float"
      suggestions={["Disegna la copertina con i protagonisti", "Copertina senza titolo: ", "Usa l'immagine che ti allego come copertina"]}
    />
  );

  const render = useMutation({ mutationFn: () => api<{ page: number; file: string }[]>("POST", `/stories/${sid}/render`, {}), onSuccess: refresh });
  const exporter = useMutation({
    mutationFn: (format: "pdf" | "cbz") => api<{ file: string; pages: number; bytes: number }>("POST", `/stories/${sid}/export`, { format }),
    onSuccess: refresh,
  });

  const view = story.data as ReaderView | undefined;
  const s = view?.story;
  if (!s) return <SectionLoading title={TITLE} error={story.error} />;

  const rendered = s.pages.filter((p) => p.rendered);
  const leaves = readerLeaves(s);
  const exports = view?.exports ?? [];
  const stale = view?.stalePages ?? [];
  // l'ultima composizione: i file esportati prima non hanno le tavole di adesso
  const lastRender = rendered.reduce((max, p) => (p.renderedAt && p.renderedAt > max ? p.renderedAt : max), "");
  const working = render.isPending || exporter.isPending;

  return (
    <SectionLayout title={TITLE} chat={chat}>
      <CoverBlock storyId={sid} story={s} onChanged={refresh} />

      <section className="mb-12">
        <SectionHeading
          title="Le tavole"
          hint={
            rendered.length
              ? `${rendered.length} di ${s.pages.length} composte · ${s.readingDirection === "rtl" ? "si legge da destra a sinistra" : "si legge da sinistra a destra"}`
              : undefined
          }
        >
          {rendered.length > 0 && (
            <Link
              to={`/p/${pid}/s/${sid}/reader/read`}
              title="Apri l'albo a tutto schermo e sfoglialo a doppia pagina"
              className="flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white shadow-sm transition hover:brightness-110"
            >
              <Icon d={ICON.book} /> Leggi l'albo
            </Link>
          )}
          {s.pages.length > 0 && (
            <SmallButton disabled={working} onClick={() => render.mutate()} title="Rimonta tutte le tavole con le ultime immagini delle vignette e le nuvolette attuali">
              {render.isPending ? "Compongo…" : rendered.length ? "Ricomponi le tavole" : "Componi le tavole"}
            </SmallButton>
          )}
        </SectionHeading>
        <ErrorNote error={render.error} />
        {stale.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-200 dark:bg-amber-950/40 dark:ring-amber-900">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 font-medium text-amber-900 dark:text-amber-200">
                <Icon d={ICON.clock} className="size-4" />
                {stale.length === 1 ? `Tavola ${stale[0]} da ricomporre` : `Tavole da ricomporre: ${stale.join(", ")}`}
              </p>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                Dopo l'ultima composizione sono cambiate le immagini delle vignette: qui {stale.length === 1 ? "la vedi" : "le vedi"} ancora con quelle di prima.
              </p>
            </div>
            <PrimaryButton disabled={working} onClick={() => render.mutate()}>
              {render.isPending ? "Compongo le tavole…" : "Ricomponi con le ultime immagini"}
            </PrimaryButton>
          </div>
        )}
        {render.isSuccess && !render.isPending && stale.length === 0 && (
          <p className="mb-3 text-sm text-emerald-600 dark:text-emerald-400">
            {render.data.length === 1 ? "Tavola ricomposta" : `${render.data.length} tavole ricomposte`} con le ultime immagini.
          </p>
        )}

        {rendered.length === 0 ? (
          <Notice title="Ancora nessuna tavola composta">
            {s.pages.length === 0 ? (
              <>
                Le tavole nascono dallo storyboard e si disegnano in{" "}
                <Link to={`/p/${pid}/s/${sid}/production`} className="text-accent hover:underline">
                  Produzione
                </Link>
                : quando le vignette sono pronte, qui le leggi come un albo.
              </>
            ) : (
              <>
                <p>
                  Quando le vignette sono disegnate in{" "}
                  <Link to={`/p/${pid}/s/${sid}/production`} className="text-accent hover:underline">
                    Produzione
                  </Link>
                  , componi le tavole: vignette e nuvolette montate sulla pagina.
                </p>
                <div className="mt-4">
                  <PrimaryButton disabled={working} onClick={() => render.mutate()}>
                    {render.isPending ? "Compongo le tavole…" : "Componi le tavole"}
                  </PrimaryButton>
                </div>
              </>
            )}
          </Notice>
        ) : (
          <PageReader storyId={sid} leaves={leaves} rtl={s.readingDirection === "rtl"} />
        )}
      </section>

      <section>
        <SectionHeading title="Esporta" hint="l'albo completo, con la copertina in testa al PDF" />
        <div className={cx(cardClass, "space-y-4 p-5")}>
          <div className="flex flex-wrap items-center gap-2">
            <PrimaryButton disabled={working || rendered.length === 0} onClick={() => exporter.mutate("pdf")}>
              {exporter.isPending && exporter.variables === "pdf" ? "Preparo il PDF…" : "Esporta PDF"}
            </PrimaryButton>
            <button
              type="button"
              disabled={working || rendered.length === 0}
              onClick={() => exporter.mutate("cbz")}
              className="rounded-lg px-3.5 py-2 text-sm font-medium text-zinc-700 ring-1 ring-zinc-200 transition hover:bg-zinc-50 disabled:opacity-50 dark:text-zinc-200 dark:ring-zinc-700 dark:hover:bg-zinc-800"
            >
              {exporter.isPending && exporter.variables === "cbz" ? "Preparo il CBZ…" : "Esporta CBZ"}
            </button>
            <span className="text-xs text-zinc-400">{rendered.length === 0 ? "Prima componi le tavole." : "CBZ: per i lettori di fumetti digitali."}</span>
          </div>
          <ErrorNote error={exporter.error} />
          {exporter.data && (
            <p className="rounded-xl bg-accent-soft px-4 py-3 text-sm dark:bg-orange-950">
              Pronto: {exporter.data.pages} {exporter.data.pages === 1 ? "pagina" : "pagine"}, {sizeLabel(exporter.data.bytes)}.{" "}
              <a href={downloadUrl(sid, exporter.data.file)} className="font-medium text-accent hover:underline">
                Scarica {exporter.data.file.replace(/^exports\//, "")}
              </a>
            </p>
          )}
          {exports.length > 0 && (
            <div>
              <p className="mb-2 text-xs tracking-wide text-zinc-400 uppercase">File esportati</p>
              <ul className="divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
                {exports.map((f) => (
                  <li key={f.file} className="flex items-center gap-3 py-2">
                    <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[11px] font-medium text-zinc-600 uppercase dark:bg-zinc-800 dark:text-zinc-300">{f.file.split(".").pop()}</span>
                    <span className="mr-auto min-w-0 truncate">{f.file.replace(/^exports\//, "")}</span>
                    {(f.at < lastRender || stale.length > 0) && (
                      <span
                        title="Esportato prima dell'ultima composizione delle tavole: esportalo di nuovo per avere le immagini di adesso"
                        className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                      >
                        tavole vecchie
                      </span>
                    )}
                    <span className="shrink-0 text-xs text-zinc-400">
                      {sizeLabel(f.bytes)} · {new Date(f.at).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })}
                    </span>
                    <a href={downloadUrl(sid, f.file)} className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs text-zinc-600 ring-1 ring-zinc-200 hover:bg-zinc-50 dark:text-zinc-300 dark:ring-zinc-700 dark:hover:bg-zinc-800">
                      <Icon d={ICON.download} /> Scarica
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>
    </SectionLayout>
  );
}

/** Copertina della storia: quella scelta in grande, le proposte come versioni, l'upload. */
function CoverBlock({ storyId, story, onChanged }: { storyId: string; story: StoryView["story"]; onChanged: () => void }) {
  const run = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn(), onSuccess: onChanged });
  const fileRef = useRef<HTMLInputElement>(null);
  const [zoom, setZoom] = useState<{ src: string; label: string }>();
  const asset = story.cover;
  const cover = coverOf(asset);
  const drawing = busy(asset.status);
  const versions = [...asset.candidates].reverse();

  const upload = (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    run.mutate(() => {
      const fd = new FormData();
      fd.append("file", f);
      return api("POST", `/stories/${storyId}/cover`, fd);
    });
  };

  return (
    <div className="mb-12 grid gap-8 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
      <button
        type="button"
        disabled={!cover}
        onClick={() => cover && setZoom({ src: storyImage(storyId, cover.file, 2048), label: `${story.title} · copertina` })}
        className="relative aspect-[2/3] overflow-hidden rounded-2xl bg-zinc-100 ring-1 ring-zinc-200 transition enabled:hover:ring-2 enabled:hover:ring-accent dark:bg-zinc-800 dark:ring-zinc-800"
      >
        {cover ? (
          <StoryImage storyId={storyId} file={cover.file} max={1000} alt={`Copertina di ${story.title}`} className={cx("size-full object-contain", drawing && "opacity-40 blur-[1px]")} />
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-2 bg-accent-soft bg-[radial-gradient(color-mix(in_oklch,var(--color-accent)_35%,transparent)_1.2px,transparent_1.7px)] bg-[size:10px_10px] px-6 text-center dark:bg-orange-950">
            <span className="font-display text-6xl text-accent drop-shadow-[3px_3px_0_var(--color-ink)]">{story.title.trim().charAt(0).toUpperCase() || "?"}</span>
            {!drawing && <span className="text-xs text-zinc-500 dark:text-zinc-400">Ancora nessuna copertina</span>}
          </div>
        )}
        {drawing && <DrawingEffect hasImage={Boolean(cover)} label="Disegno la copertina…" />}
      </button>

      <aside className="space-y-5 text-sm">
        <div className="space-y-2">
          <p className="text-xs tracking-wide text-zinc-400 uppercase">Copertina{cover?.engine === "upload" ? " · immagine tua" : ""}</p>
          <p className="text-2xl font-semibold tracking-tight">{story.title}</p>
          <p className="leading-relaxed text-zinc-600 dark:text-zinc-400">
            È la prima pagina del PDF e l'immagine della storia nel progetto. Chiedila alla chat, oppure carica un'immagine tua.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SmallButton disabled={run.isPending || drawing} onClick={() => fileRef.current?.click()}>
            {run.isPending ? "Carico…" : "Carica un'immagine"}
          </SmallButton>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => (upload(e.target.files), (e.target.value = ""))} />
        </div>

        {asset.status === "failed" && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950 dark:text-red-300">
            Copertina non riuscita{asset.error ? `: ${asset.error}` : ""}. Chiedi alla chat di riprovare.
          </p>
        )}
        <ErrorNote error={run.error} />

        {versions.length > 1 && (
          <div>
            <p className="mb-2 text-xs tracking-wide text-zinc-400 uppercase">Versioni</p>
            <div className="-m-1 flex gap-3 overflow-x-auto p-1">
              {versions.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  disabled={run.isPending}
                  title={v.id === cover?.id ? "Copertina in uso" : "Usa questa copertina"}
                  onClick={() => v.id !== cover?.id && run.mutate(() => api("POST", `/stories/${storyId}/cover/${v.id}/approve`, {}))}
                  className={cx("relative w-20 shrink-0 overflow-hidden rounded-xl ring-2 transition", v.id === cover?.id ? "ring-accent" : "ring-transparent hover:ring-zinc-300")}
                >
                  <StoryImage storyId={storyId} file={v.file} max={300} alt="" className="aspect-[2/3] w-full bg-ink object-contain" />
                  {v.engine === "upload" && (
                    <span title="Immagine caricata" className="absolute right-1 bottom-1 flex size-5 items-center justify-center rounded-full bg-black/60 text-white">
                      <Icon d={ICON.camera} className="size-3" />
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </aside>

      {zoom && <Lightbox {...zoom} onClose={() => setZoom(undefined)} />}
    </div>
  );
}

/** Lettore: una tavola grande alla volta, frecce e miniature nel verso di lettura. */
function PageReader({ storyId, leaves, rtl }: { storyId: string; leaves: Leaf[]; rtl: boolean }) {
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(false);
  const stripRef = useRef<HTMLDivElement>(null);
  const i = Math.min(index, leaves.length - 1);
  const leaf = leaves[i]!;
  const go = (delta: number) => setIndex((n) => Math.max(0, Math.min(leaves.length - 1, Math.min(n, leaves.length - 1) + delta)));

  // frecce della tastiera: in un manga (rtl) la freccia a sinistra va avanti
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (zoom || e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      if (e.key === "ArrowRight") go(rtl ? -1 : 1);
      else if (e.key === "ArrowLeft") go(rtl ? 1 : -1);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // tiene in vista la miniatura della tavola aperta
  useEffect(() => {
    stripRef.current?.querySelector<HTMLElement>(`[data-leaf="${leaf.key}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }, [leaf.key]);

  const prev = (
    <NavArrow label="Tavola precedente" disabled={i === 0} onClick={() => go(-1)} flip={!rtl} />
  );
  const next = (
    <NavArrow label="Tavola successiva" disabled={i === leaves.length - 1} onClick={() => go(1)} flip={rtl} />
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-center gap-3">
        {rtl ? next : prev}
        <button
          type="button"
          onClick={() => setZoom(true)}
          aria-label={`Ingrandisci ${leaf.label}`}
          className="relative overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800"
        >
          <StoryImage key={`${leaf.key}-${leaf.version}`} storyId={storyId} file={leaf.file} version={leaf.version} max={1600} alt={leaf.label} className="max-h-[78vh] w-auto" />
        </button>
        {rtl ? prev : next}
      </div>
      <p className="text-center text-xs text-zinc-500">
        {leaf.label} · {i + 1} di {leaves.length} <span className="text-zinc-400">· frecce della tastiera per sfogliare</span>
      </p>

      <div ref={stripRef} className={cx("-m-1 flex gap-2 overflow-x-auto p-1", rtl && "flex-row-reverse")}>
        {leaves.map((l, n) => (
          <button
            key={l.key}
            type="button"
            data-leaf={l.key}
            title={l.label}
            onClick={() => setIndex(n)}
            className={cx("w-16 shrink-0 overflow-hidden rounded-lg ring-2 transition", n === i ? "ring-accent" : "ring-transparent opacity-70 hover:opacity-100 hover:ring-zinc-300")}
          >
            <StoryImage key={l.version} storyId={storyId} file={l.file} version={l.version} max={200} alt="" className="aspect-[2/3] w-full bg-ink object-contain" />
          </button>
        ))}
      </div>

      {zoom && <Lightbox src={storyImage(storyId, leaf.file, 2048, undefined, leaf.version)} label={leaf.label} onClose={() => setZoom(false)} />}
    </div>
  );
}

function NavArrow({ label, disabled, onClick, flip }: { label: string; disabled: boolean; onClick: () => void; flip: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-zinc-600 shadow-sm ring-1 ring-zinc-200 transition hover:text-accent disabled:opacity-30 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-zinc-700"
    >
      {/* chevron ruotato: flip = punta a sinistra */}
      <Icon d={ICON.chevron} className={cx("size-5", flip ? "rotate-90" : "-rotate-90")} />
    </button>
  );
}
