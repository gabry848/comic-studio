import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, coverOf, storyImage, type Location, type OutdatedItem, type Story } from "../api";
import { ChatPanel } from "../components/ChatPanel";
import { LibraryPicker } from "../components/LibraryPicker";
import { Lightbox } from "../components/Lightbox";
import {
  AskChat,
  backLinkClass,
  busy,
  cardClass,
  DrawingEffect,
  headerButtonClass,
  Icon,
  ICON,
  MenuItem,
  OutdatedMark,
  OutdatedNote,
  OverlayActions,
  OverlayButton,
  SectionHeading,
  SectionLoading,
  useStory,
} from "../components/section";
import { BibleBar, ProjectAddCard, RemoveCastButton } from "../components/BibleBar";
import { SectionLayout } from "../components/Shell";
import { StoryImage } from "../components/StoryImage";
import { askConfirm } from "../components/ConfirmDialog";
import { confirmImpact } from "../components/Outdated";
import { cx, ErrorNote } from "../components/ui";
import { prefillChat } from "../events";

/**
 * Sezione Ambienti: come i Personaggi, le immagini dei luoghi in primo piano e
 * niente moduli. Si cambia tutto con la chat; qui si sceglie la versione, si
 * caricano riferimenti, si organizzano le viste (altre inquadrature dello
 * stesso luogo) e si vede dove compare il luogo nella storia.
 */

type Panel = Story["panels"][number];
type View = Location["views"][number];

const drawing = (l: Location) => busy(l.image.status);
const drawingAny = (l: Location) => drawing(l) || l.views.some((v) => busy(v.image.status));

export function Locations() {
  const { pid, sid, lid } = useParams() as { pid: string; sid: string; lid?: string };
  const qc = useQueryClient();
  const story = useStory(sid, (v) => v.story.locations.some(drawingAny));
  const s = story.data?.story;
  const outdated = story.data?.outdated.locations;
  const selected = s?.locations.find((l) => l.id === lid);
  const refresh = () => qc.invalidateQueries({ queryKey: ["story", sid] });
  const [libraryOpen, setLibraryOpen] = useState(false);
  const list = `/p/${pid}/s/${sid}/locations`;

  const chat = (
    <ChatPanel
      ctx={{ projectId: pid, storyId: sid, section: "locations", entityKind: selected ? "location" : undefined, entityId: selected?.id }}
      variant="float"
      suggestions={
        selected
          ? LOCATION_SUGGESTIONS
          : s?.locations.length
            ? ["Aggiungi un ambiente: ", "Disegna gli ambienti che mancano", "Usa dalla libreria l'ambiente "]
            : ["Crea gli ambienti principali della storia", "Usa dalla libreria l'ambiente "]
      }
    />
  );

  if (!s) return <SectionLoading title="Ambienti" error={story.error} />;

  if (selected) {
    return (
      <SectionLayout
        title={selected.name}
        actions={
          <>
            <Link to={list} className={backLinkClass}>
              ← Tutti gli ambienti
            </Link>
            <DeleteLocation storyId={sid} l={selected} backTo={list} onDone={refresh} />
          </>
        }
        chat={chat}
      >
        <LocationView storyId={sid} story={s} l={selected} outdated={outdated?.[selected.id]} onChanged={refresh} />
      </SectionLayout>
    );
  }

  return (
    <SectionLayout
      title="Ambienti"
      actions={
        <button type="button" onClick={() => setLibraryOpen((o) => !o)} className={headerButtonClass}>
          Dalla libreria
        </button>
      }
      chat={chat}
    >
      <BibleBar pid={pid} sid={sid} section="locations" />
      {libraryOpen && <LibraryPicker kind="location" storyId={sid} onClose={() => setLibraryOpen(false)} onUsed={refresh} />}
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {s.locations.map((l) => (
          <Link key={l.id} to={`${list}/${l.id}`} className="group block">
            <Scene storyId={sid} l={l} outdated={outdated?.[l.id]} max={800} className="aspect-[3/2] rounded-2xl ring-1 ring-zinc-200 transition group-hover:ring-2 group-hover:ring-accent dark:ring-zinc-800" />
            <p className="mt-2 font-medium">{l.name}</p>
            <p className="line-clamp-1 text-xs text-zinc-500">
              {scenesLabel(usedIn(s, l.id).length)}
              {l.views.length > 0 && ` · ${viewsLabel(l.views.length)}`}
            </p>
          </Link>
        ))}
        <ProjectAddCard
          sid={sid}
          kind="location"
          className="aspect-[3/2]"
          label={s.locations.length ? "Nuovo ambiente" : "Crea gli ambienti"}
          prompt={s.locations.length ? "Aggiungi un ambiente: " : "Crea gli ambienti principali della storia"}
        />
      </div>
    </SectionLayout>
  );
}

/** Suggerimenti della chat nella scheda di un ambiente: l'immagine, poi le viste. */
const LOCATION_SUGGESTIONS = [
  "Cambia l'atmosfera: ",
  "Fammi altre 2 versioni",
  "Di notte, con la pioggia",
  "Più dettagli nell'architettura",
  "Aggiungi la vista dall'alto",
  "Aggiungi una vista di lato",
  "Aggiungi una vista dall'interno",
  "Aggiungi un dettaglio: ",
];

const usedIn = (s: Story, id: string) => s.panels.filter((p) => p.locationId === id).sort((a, b) => a.page - b.page || a.index - b.index);
const scenesLabel = (n: number) => (n === 0 ? "non ancora usato nelle vignette" : n === 1 ? "in 1 vignetta" : `in ${n} vignette`);
const viewsLabel = (n: number) => (n === 1 ? "1 vista" : `${n} viste`);

/** Immagine del luogo: quella scelta, o l'ultima caricata dall'autore. */
function Scene({ storyId, l, outdated, max = 900, className }: { storyId: string; l: Location; outdated?: OutdatedItem; max?: number; className?: string }) {
  const img = coverOf(l.image) ?? l.uploads.at(-1);
  return (
    <div className={cx("relative overflow-hidden bg-zinc-100 dark:bg-zinc-800", className)}>
      {img ? (
        <StoryImage storyId={storyId} file={img.file} max={max} alt={l.name} className={cx("size-full object-cover transition", drawing(l) && "opacity-40 blur-[1px]")} />
      ) : (
        <div className={cx("flex size-full items-center justify-center font-display text-6xl text-zinc-300 dark:text-zinc-600", drawing(l) && "animate-pulse")}>{l.name.charAt(0)}</div>
      )}
      {drawing(l) && <DrawingEffect hasImage={Boolean(img)} />}
      {!drawing(l) && outdated && (
        <span className="absolute top-2 left-2">
          <OutdatedMark item={outdated} />
        </span>
      )}
      {l.image.status === "failed" && (
        <div className="absolute inset-x-2 bottom-2 rounded-lg bg-red-50/95 px-2 py-1 text-xs text-red-700 dark:bg-red-950/95 dark:text-red-300">Immagine non riuscita: chiedi alla chat di riprovare.</div>
      )}
    </div>
  );
}

function LocationView({ storyId, story, l, outdated, onChanged }: { storyId: string; story: Story; l: Location; outdated?: OutdatedItem; onChanged: () => void }) {
  const run = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn(), onSuccess: onChanged });
  const fileRef = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState(false);
  const [zoom, setZoom] = useState<{ src: string; label: string }>();
  const img = coverOf(l.image) ?? l.uploads.at(-1);
  const versions = l.image.candidates;
  const scenes = usedIn(story, l.id);

  const upload = (files: FileList | null) =>
    run.mutate(async () => {
      for (const f of Array.from(files ?? [])) {
        const fd = new FormData();
        fd.append("file", f);
        await api("POST", `/stories/${storyId}/cast/location/${l.id}/uploads`, fd);
      }
    });

  return (
    <div className="space-y-10">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <button
          type="button"
          disabled={!img}
          onClick={() => img && setZoom({ src: storyImage(storyId, img.file, 2048), label: l.name })}
          className="block self-start overflow-hidden rounded-2xl ring-1 ring-zinc-200 transition enabled:hover:ring-2 enabled:hover:ring-accent dark:ring-zinc-800"
        >
          <Scene storyId={storyId} l={l} outdated={outdated} max={1600} className="aspect-[3/2]" />
        </button>

        <aside className="space-y-5 text-sm">
          <div className="space-y-2">
            <p className="text-xs tracking-wide text-zinc-400 uppercase">{scenesLabel(scenes.length)}</p>
            {l.description ? (
              <p className="text-base leading-relaxed">{l.description}</p>
            ) : (
              <AskChat prompt={`Scrivi la descrizione di ${l.name}`}>Ancora nessuna descrizione: chiedila alla chat.</AskChat>
            )}
          </div>

          {!drawing(l) && <OutdatedNote item={outdated} what="L'immagine dell'ambiente" hint="Resta com'è finché non la ridisegni: chiedi alla chat una nuova versione e poi sceglila." accept={{ storyId, kind: "location", id: l.id }} />}

          <div>
            <p className="mb-2 text-xs text-zinc-500">Le tue immagini di riferimento</p>
            <div className="flex flex-wrap gap-2">
              {l.uploads.map((u) => (
                <div key={u.id} className="group relative h-16 w-24 overflow-hidden rounded-lg ring-1 ring-zinc-200 dark:ring-zinc-800">
                  <StoryImage storyId={storyId} file={u.file} max={200} alt="" className="size-full object-cover" />
                  <button
                    type="button"
                    aria-label="Togli"
                    onClick={() => run.mutate(() => api("DELETE", `/stories/${storyId}/cast/location/${l.id}/uploads/${u.id}`))}
                    className="absolute top-0.5 right-0.5 hidden size-5 items-center justify-center rounded-full bg-black/60 text-xs text-white group-hover:flex"
                  >
                    ×
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex h-16 w-24 items-center justify-center rounded-lg border-2 border-dashed border-zinc-300 text-xl text-zinc-400 hover:border-accent hover:text-accent dark:border-zinc-700"
                aria-label="Carica un'immagine"
              >
                +
              </button>
              <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
            </div>
            {l.uploads.length > 0 && <p className="mt-2 text-xs text-zinc-400">La chat le usa come riferimento quando ridisegna {l.name}.</p>}
          </div>

          <div className="relative">
            <button type="button" onClick={() => setMenu((m) => !m)} className="rounded-lg px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
              Altro…
            </button>
            {menu && (
              <div className="absolute left-0 z-10 mt-1 w-56 rounded-xl bg-white p-1 text-sm shadow-xl ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-700">
                <MenuItem onClick={() => (setMenu(false), run.mutate(() => api("POST", "/library/publish", { storyId, kind: "location", entityId: l.id })))}>
                  {l.templateRef ? "Pubblica una nuova versione nella libreria" : "Pubblica nella libreria"}
                </MenuItem>
                {l.templateRef && (
                  <MenuItem
                    onClick={() =>
                      (setMenu(false), void askConfirm({ title: "Riprendere l'ultima versione dal template?", message: "Le modifiche fatte qui verranno sostituite.", confirmLabel: "Aggiorna", danger: true }).then((ok) => ok && run.mutate(() => api("POST", "/library/update", { storyId, kind: "location", entityId: l.id }))))
                    }
                  >
                    Aggiorna dal template
                  </MenuItem>
                )}
              </div>
            )}
          </div>
          <ErrorNote error={run.error} />
        </aside>
      </div>

      <Views storyId={storyId} l={l} onChanged={onChanged} onZoom={(file, label) => setZoom({ src: storyImage(storyId, file, 2048), label })} />

      {versions.length > 1 && (
        <section>
          <SectionHeading title="Versioni" hint="dell'immagine principale · tocca una versione per usarla nelle vignette" />
          <div className="-m-1 flex gap-3 overflow-x-auto p-1">
            {[...versions].reverse().map((v) => (
              <button
                key={v.id}
                type="button"
                disabled={run.isPending}
                title={v.id === l.image.approvedId ? "Versione in uso" : "Usa questa versione per le vignette"}
                onClick={async () =>
                  v.id !== l.image.approvedId &&
                  (await confirmImpact(storyId, { type: "approve", kind: "location", id: l.id, imageId: v.id }, { title: "Usare questa versione?", confirmLabel: "Usa questa versione" })) &&
                  run.mutate(() => api("POST", `/stories/${storyId}/design/approve`, { kind: "location", id: l.id, imageId: v.id }))
                }
                className={cx("w-40 shrink-0 overflow-hidden rounded-xl ring-2 transition", v.id === l.image.approvedId ? "ring-accent" : "ring-transparent hover:ring-zinc-300")}
              >
                <StoryImage storyId={storyId} file={v.file} max={400} alt="" className="aspect-[3/2] w-full object-cover" />
              </button>
            ))}
          </div>
        </section>
      )}

      <section>
        <SectionHeading title="Nella storia" />
        {scenes.length ? (
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {scenes.map((p) => (
              <SceneThumb
                key={p.id}
                storyId={storyId}
                p={p}
                view={l.views.find((v) => v.id === p.locationViewId)}
                onZoom={(file) => setZoom({ src: storyImage(storyId, file, 2048), label: `Tavola ${p.page} · vignetta ${p.index}` })}
              />
            ))}
          </div>
        ) : (
          <p className="text-sm text-zinc-400">Nessuna vignetta ancora ambientata qui: le vedrai quando la sceneggiatura lo userà.</p>
        )}
      </section>

      {zoom && <Lightbox {...zoom} onClose={() => setZoom(undefined)} />}
    </div>
  );
}

/**
 * Viste del luogo: altre inquadrature dello stesso posto, ognuna con le sue
 * versioni. Si trascinano per riordinarle: le prime fanno da riferimento alle
 * vignette che non ne scelgono una.
 */
function Views({ storyId, l, onChanged, onZoom }: { storyId: string; l: Location; onChanged: () => void; onZoom: (file: string, label: string) => void }) {
  const base = `/stories/${storyId}/cast/location/${l.id}/views`;
  // ordine mostrato mentre il server salva quello nuovo, così le card non tornano indietro
  const [order, setOrder] = useState<string[]>();
  const run = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn(), onSuccess: onChanged });
  const reorder = useMutation({
    mutationFn: (ids: string[]) => api("POST", `${base}/order`, { ids }),
    onMutate: (ids) => setOrder(ids),
    onSuccess: onChanged,
    onSettled: () => setOrder(undefined),
  });
  const [dragId, setDragId] = useState<string>();
  const [overId, setOverId] = useState<string>();
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadTo = useRef<string | undefined>(undefined);
  const views = order ? order.map((id) => l.views.find((v) => v.id === id)).filter((v): v is View => Boolean(v)) : l.views;
  const pending = run.isPending || reorder.isPending;

  const pick = (viewId?: string) => {
    uploadTo.current = viewId;
    fileRef.current?.click();
  };
  const upload = (files: FileList | null) => {
    const viewId = uploadTo.current;
    run.mutate(async () => {
      for (const f of Array.from(files ?? [])) {
        const fd = new FormData();
        fd.append("file", f);
        if (viewId) fd.append("viewId", viewId);
        await api("POST", `${base}/upload`, fd);
      }
    });
    if (fileRef.current) fileRef.current.value = "";
  };
  const drop = (targetId: string) => {
    const from = views.findIndex((v) => v.id === dragId);
    const to = views.findIndex((v) => v.id === targetId);
    setDragId(undefined);
    setOverId(undefined);
    if (from < 0 || to < 0 || from === to) return;
    const ids = views.map((v) => v.id);
    ids.splice(to, 0, ...ids.splice(from, 1));
    reorder.mutate(ids);
  };

  return (
    <section>
      <SectionHeading
        title="Viste"
        hint={views.length > 1 ? "trascinale per riordinarle: le prime guidano le vignette" : undefined}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {views.map((v) => (
          <ViewCard
            key={v.id}
            storyId={storyId}
            l={l}
            v={v}
            base={base}
            busy={pending}
            dragging={dragId === v.id}
            over={overId === v.id && dragId !== v.id}
            onDragStart={() => setDragId(v.id)}
            onDragOver={() => dragId && setOverId(v.id)}
            onDragEnd={() => (setDragId(undefined), setOverId(undefined))}
            onDrop={() => drop(v.id)}
            onUpload={() => pick(v.id)}
            onZoom={(file) => onZoom(file, `${l.name} · ${v.name}`)}
            onAction={(fn) => run.mutate(fn)}
          />
        ))}
        <AddViewCard name={l.name} disabled={pending} onUpload={() => pick()} />
      </div>
      <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
      <div className="mt-2">
        <ErrorNote error={run.error ?? reorder.error} />
      </div>
    </section>
  );
}

function ViewCard({
  storyId,
  l,
  v,
  base,
  busy: disabled,
  dragging,
  over,
  onDragStart,
  onDragOver,
  onDragEnd,
  onDrop,
  onUpload,
  onZoom,
  onAction,
}: {
  storyId: string;
  l: Location;
  v: View;
  base: string;
  busy: boolean;
  dragging: boolean;
  over: boolean;
  onDragStart: () => void;
  onDragOver: () => void;
  onDragEnd: () => void;
  onDrop: () => void;
  onUpload: () => void;
  onZoom: (file: string) => void;
  onAction: (fn: () => Promise<unknown>) => void;
}) {
  const [editing, setEditing] = useState(false);
  const img = coverOf(v.image);
  const versions = v.image.candidates;
  const generating = busy(v.image.status);
  const photo = img?.engine === "upload";
  const draw = () => onAction(() => api("POST", `${base}/generate`, { viewIds: [v.id] }));
  const rename = (name: string) => {
    setEditing(false);
    if (name.trim() && name.trim() !== v.name) onAction(() => api("POST", base, { id: v.id, name: name.trim() }));
  };
  return (
    <div
      draggable={!editing}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", v.id);
        onDragStart();
      }}
      onDragOver={(e) => {
        e.preventDefault();
        onDragOver();
      }}
      onDragEnd={onDragEnd}
      onDrop={(e) => {
        e.preventDefault();
        onDrop();
      }}
      className={cx("group", cardClass, "transition", !editing && "cursor-grab active:cursor-grabbing", dragging && "opacity-40", over && "ring-2 ring-accent")}
    >
      <div className="relative aspect-[3/2] bg-zinc-50 dark:bg-zinc-950">
        <button type="button" disabled={!img} onClick={() => img && onZoom(img.file)} aria-label={`Ingrandisci ${v.name}`} className="block size-full">
          {img && <StoryImage storyId={storyId} file={img.file} max={900} alt={`${l.name}: ${v.name}`} className={cx("size-full object-cover", generating && "opacity-40")} />}
        </button>
        {generating && <DrawingEffect hasImage={Boolean(img)} />}

        {photo && !generating && (
          <span className="absolute top-2 left-2 flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-medium text-zinc-600 shadow-sm dark:bg-zinc-900/90 dark:text-zinc-300">
            <Icon d={ICON.camera} className="size-3" /> la tua immagine
          </span>
        )}

        <OverlayActions>
          {img && !generating && (
            <OverlayButton label={photo ? "Ridisegna nello stile della storia" : "Ridisegna"} disabled={disabled} onClick={draw}>
              <Icon d={ICON.redraw} />
            </OverlayButton>
          )}
          <OverlayButton label="Carica un'immagine per questa vista" disabled={disabled || generating} onClick={onUpload}>
            <Icon d={ICON.camera} />
          </OverlayButton>
          <OverlayButton
            label="Elimina"
            danger
            disabled={disabled}
            onClick={() =>
              void askConfirm({
                title: `Eliminare la vista «${v.name}»?`,
                message: "Le vignette che la usano torneranno all'immagine principale del luogo. Le immagini restano salvate su disco.",
                confirmLabel: "Elimina",
                danger: true,
              }).then((ok) => ok && onAction(() => api("DELETE", `${base}/${v.id}`)))
            }
          >
            <Icon d={ICON.trash} />
          </OverlayButton>
        </OverlayActions>

        {!img && !generating && (
          <button
            type="button"
            disabled={disabled}
            onClick={draw}
            className="absolute inset-0 m-auto h-fit w-fit rounded-full bg-white/95 px-3 py-1.5 text-xs font-medium shadow ring-1 ring-zinc-200 transition hover:text-accent disabled:opacity-50 dark:bg-zinc-900/95 dark:ring-zinc-700"
          >
            Disegna
          </button>
        )}
      </div>

      <div className="space-y-2 p-3">
        <div className="flex items-center gap-2">
          {editing ? (
            <input
              autoFocus
              defaultValue={v.name}
              onFocus={(e) => e.currentTarget.select()}
              aria-label="Nome della vista"
              onBlur={(e) => rename(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
                if (e.key === "Escape") setEditing(false);
              }}
              className="-mx-1 mr-auto min-w-0 flex-1 rounded-md bg-white px-1 font-medium outline-none ring-2 ring-accent dark:bg-zinc-900"
            />
          ) : (
            <button type="button" onClick={() => setEditing(true)} title="Rinomina" className="-mx-1 mr-auto min-w-0 truncate rounded-md px-1 text-left font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800">
              {v.name}
            </button>
          )}
          {versions.length > 1 && <span className="shrink-0 text-[11px] text-zinc-400">{versions.length} versioni</span>}
        </div>
        {v.description && <p className="text-xs leading-relaxed text-zinc-500">{v.description}</p>}
        {versions.length > 1 && (
          <div className="-m-0.5 flex gap-1.5 overflow-x-auto p-0.5">
            {[...versions].reverse().map((x) => (
              <button
                key={x.id}
                type="button"
                disabled={disabled}
                title={x.id === img?.id ? "Versione in uso" : "Usa questa versione"}
                onClick={() => x.id !== img?.id && onAction(() => api("POST", `${base}/${v.id}/select`, { imageId: x.id }))}
                className={cx("h-9 w-14 shrink-0 overflow-hidden rounded-md ring-2 transition", x.id === img?.id ? "ring-accent" : "ring-transparent hover:ring-zinc-300 dark:hover:ring-zinc-600")}
              >
                <StoryImage storyId={storyId} file={x.file} max={160} alt="" className="size-full object-cover" />
              </button>
            ))}
          </div>
        )}
        {v.image.status === "failed" && <p className="text-xs text-red-600">Non riuscita: {v.image.error}</p>}
      </div>
    </div>
  );
}

/** "+" delle viste: al passaggio del mouse si divide in "carica un'immagine" e "aggiungi con l'agent". */
function AddViewCard({ name, disabled, onUpload }: { name: string; disabled: boolean; onUpload: () => void }) {
  const [split, setSplit] = useState(false);
  const dashed = "min-h-40 rounded-2xl border-2 border-dashed text-sm text-zinc-500 transition";
  const half = "flex flex-1 flex-col items-center justify-center gap-1 px-3 text-center transition hover:bg-accent-soft hover:text-accent disabled:opacity-50 dark:hover:bg-orange-950";
  return split ? (
    <div onMouseLeave={() => setSplit(false)} className={cx("flex flex-col overflow-hidden border-accent", dashed)}>
      <button type="button" disabled={disabled} onClick={() => (setSplit(false), onUpload())} className={half}>
        <span className="text-2xl leading-none">↑</span>
        <span className="font-medium">Carica un'immagine</span>
      </button>
      <div className="mx-4 border-t-2 border-dashed border-accent/50" />
      <button type="button" onClick={() => (setSplit(false), prefillChat(`Aggiungi una vista di ${name}: `))} className={half}>
        <span className="text-2xl leading-none">✦</span>
        <span className="font-medium">Aggiungi con l'agent</span>
      </button>
    </div>
  ) : (
    <button
      type="button"
      onMouseEnter={() => setSplit(true)}
      onClick={() => setSplit(true)}
      className={cx("flex flex-col items-center justify-center gap-1 border-zinc-300 hover:border-accent hover:text-accent dark:border-zinc-700", dashed)}
    >
      <span className="text-2xl leading-none">+</span>
      Aggiungi una vista
    </button>
  );
}

/** Vignetta ambientata nel luogo: l'immagine definitiva, la bozza o la descrizione. */
function SceneThumb({ storyId, p, view, onZoom }: { storyId: string; p: Panel; view?: View; onZoom: (file: string) => void }) {
  const v = p.versions.find((x) => x.id === p.selectedVersionId) ?? p.versions.at(-1) ?? p.thumb;
  return (
    <button type="button" disabled={!v} onClick={() => v && onZoom(v.file)} title={p.description} className="group text-left">
      <div className="aspect-square overflow-hidden rounded-xl bg-zinc-100 ring-1 ring-zinc-200 transition group-enabled:group-hover:ring-2 group-enabled:group-hover:ring-accent dark:bg-zinc-800 dark:ring-zinc-800">
        {v ? (
          <StoryImage storyId={storyId} file={v.file} max={300} alt="" className={cx("size-full object-cover", !p.versions.length && "opacity-60")} />
        ) : (
          <p className="line-clamp-5 p-2 text-[11px] leading-snug text-zinc-500">{p.description}</p>
        )}
      </div>
      <p className="mt-1 truncate text-xs text-zinc-500" title={view ? `Disegnata dalla vista «${view.name}»` : undefined}>
        Tavola {p.page} · {p.index}
        {view && <span className="text-zinc-400"> · {view.name}</span>}
      </p>
    </button>
  );
}

/** Elimina il luogo dalla storia, dopo conferma (le immagini restano su disco). */
function DeleteLocation({ storyId, l, backTo, onDone }: { storyId: string; l: Location; backTo: string; onDone: () => void }) {
  const nav = useNavigate();
  const remove = useMutation({
    mutationFn: () => api("DELETE", `/stories/${storyId}/cast/location/${l.id}`),
    onSuccess: () => {
      onDone();
      nav(backTo);
    },
  });
  return <RemoveCastButton sid={storyId} kind="location" id={l.id} name={l.name} onRemove={() => remove.mutate()} pending={remove.isPending} error={remove.error} />;
}
