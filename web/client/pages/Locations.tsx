import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, coverOf, storyImage, type Location, type Story } from "../api";
import { ChatPanel } from "../components/ChatPanel";
import { LibraryPicker } from "../components/LibraryPicker";
import { Lightbox } from "../components/Lightbox";
import {
  AskChat,
  backLinkClass,
  busy,
  ChatChips,
  DeleteButton,
  DrawingEffect,
  headerButtonClass,
  MenuItem,
  SectionHeading,
  SectionLoading,
  useStory,
} from "../components/section";
import { BibleBar, ProjectAddCard } from "../components/BibleBar";
import { SectionLayout } from "../components/Shell";
import { StoryImage } from "../components/StoryImage";
import { askConfirm } from "../components/ConfirmDialog";
import { cx, ErrorNote } from "../components/ui";

/**
 * Sezione Ambienti: come i Personaggi, le immagini dei luoghi in primo piano e
 * niente moduli. Si cambia tutto con la chat; qui si sceglie la versione, si
 * caricano riferimenti e si vede dove compare il luogo nella storia.
 */

type Panel = Story["panels"][number];

const drawing = (l: Location) => busy(l.image.status);

export function Locations() {
  const { pid, sid, lid } = useParams() as { pid: string; sid: string; lid?: string };
  const qc = useQueryClient();
  const story = useStory(sid, (v) => v.story.locations.some(drawing));
  const s = story.data?.story;
  const selected = s?.locations.find((l) => l.id === lid);
  const refresh = () => qc.invalidateQueries({ queryKey: ["story", sid] });
  const [libraryOpen, setLibraryOpen] = useState(false);
  const list = `/p/${pid}/s/${sid}/locations`;

  const chat = <ChatPanel ctx={{ projectId: pid, storyId: sid, section: "locations", entityKind: selected ? "location" : undefined, entityId: selected?.id }} variant="float" />;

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
        <LocationView storyId={sid} story={s} l={selected} onChanged={refresh} />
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
            <Scene storyId={sid} l={l} max={800} className="aspect-[3/2] rounded-2xl ring-1 ring-zinc-200 transition group-hover:ring-2 group-hover:ring-accent dark:ring-zinc-800" />
            <p className="mt-2 font-medium">{l.name}</p>
            <p className="line-clamp-1 text-xs text-zinc-500">{scenesLabel(usedIn(s, l.id).length)}</p>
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

const usedIn = (s: Story, id: string) => s.panels.filter((p) => p.locationId === id).sort((a, b) => a.page - b.page || a.index - b.index);
const scenesLabel = (n: number) => (n === 0 ? "non ancora usato nelle vignette" : n === 1 ? "in 1 vignetta" : `in ${n} vignette`);

/** Immagine del luogo: quella scelta, o l'ultima caricata dall'autore. */
function Scene({ storyId, l, max = 900, className }: { storyId: string; l: Location; max?: number; className?: string }) {
  const img = coverOf(l.image) ?? l.uploads.at(-1);
  return (
    <div className={cx("relative overflow-hidden bg-zinc-100 dark:bg-zinc-800", className)}>
      {img ? (
        <StoryImage storyId={storyId} file={img.file} max={max} alt={l.name} className={cx("size-full object-cover transition", drawing(l) && "opacity-40 blur-[1px]")} />
      ) : (
        <div className={cx("flex size-full items-center justify-center font-display text-6xl text-zinc-300 dark:text-zinc-600", drawing(l) && "animate-pulse")}>{l.name.charAt(0)}</div>
      )}
      {drawing(l) && <DrawingEffect hasImage={Boolean(img)} />}
      {l.image.status === "failed" && (
        <div className="absolute inset-x-2 bottom-2 rounded-lg bg-red-50/95 px-2 py-1 text-xs text-red-700 dark:bg-red-950/95 dark:text-red-300">Immagine non riuscita: chiedi alla chat di riprovare.</div>
      )}
    </div>
  );
}

function LocationView({ storyId, story, l, onChanged }: { storyId: string; story: Story; l: Location; onChanged: () => void }) {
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
          <Scene storyId={storyId} l={l} max={1600} className="aspect-[3/2]" />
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

          <ChatChips items={["Cambia l'atmosfera: ", "Fammi altre 2 versioni", "Di notte, con la pioggia", "Più dettagli nell'architettura"]} />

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

      {versions.length > 1 && (
        <section>
          <SectionHeading title="Versioni" hint="tocca una versione per usarla nelle vignette" />
          <div className="-m-1 flex gap-3 overflow-x-auto p-1">
            {[...versions].reverse().map((v) => (
              <button
                key={v.id}
                type="button"
                disabled={run.isPending}
                title={v.id === l.image.approvedId ? "Versione in uso" : "Usa questa versione per le vignette"}
                onClick={() => v.id !== l.image.approvedId && run.mutate(() => api("POST", `/stories/${storyId}/design/approve`, { kind: "location", id: l.id, imageId: v.id }))}
                className={cx("w-40 shrink-0 overflow-hidden rounded-xl ring-2 transition", v.id === l.image.approvedId ? "ring-accent" : "ring-transparent hover:ring-zinc-300")}
              >
                <StoryImage storyId={storyId} file={v.file} max={400} alt="" className="aspect-[3/2] w-full object-cover" />
              </button>
            ))}
          </div>
        </section>
      )}

      <section>
        <SectionHeading title="Nella storia" hint="le vignette ambientate qui" />
        {scenes.length ? (
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {scenes.map((p) => (
              <SceneThumb key={p.id} storyId={storyId} p={p} onZoom={(file) => setZoom({ src: storyImage(storyId, file, 2048), label: `Tavola ${p.page} · vignetta ${p.index}` })} />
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

/** Vignetta ambientata nel luogo: l'immagine definitiva, la bozza o la descrizione. */
function SceneThumb({ storyId, p, onZoom }: { storyId: string; p: Panel; onZoom: (file: string) => void }) {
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
      <p className="mt-1 text-xs text-zinc-500">
        Tavola {p.page} · {p.index}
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
  return (
    <DeleteButton
      pending={remove.isPending}
      title={remove.error ? (remove.error as Error).message : undefined}
      onClick={() =>
        void askConfirm({ title: `Eliminare ${l.name} dalla storia?`, message: "Le sue immagini restano salvate su disco, ma le vignette ambientate qui perdono il riferimento.", confirmLabel: "Elimina", danger: true }).then(
          (ok) => ok && remove.mutate(),
        )
      }
    />
  );
}
