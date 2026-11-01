import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useParams } from "react-router";
import { api, coverOf, storyImage, type ImageVersion, type Style } from "../api";
import { BibleBar, StyleAddCard, useStoryBible } from "../components/BibleBar";
import { ChatPanel } from "../components/ChatPanel";
import { LibraryPicker } from "../components/LibraryPicker";
import { Lightbox } from "../components/Lightbox";
import {
  AskChat,
  AskImage,
  busy,
  cardClass,
  DrawingEffect,
  headerButtonClass,
  Icon,
  ICON,
  MenuItem,
  Notice,
  OverlayActions,
  OverlayButton,
  SectionHeading,
  SectionLoading,
  useStory,
} from "../components/section";
import { SectionLayout } from "../components/Shell";
import { ScopeSwitch } from "../components/ScopeSwitch";
import { StoryImage } from "../components/StoryImage";
import { PresetArt, useStylePresets, type StylePreset } from "../components/StylePresets";
import { cx, ErrorNote } from "../components/ui";
import { askConfirm } from "../components/ConfirmDialog";
import { confirmImpact } from "../components/Outdated";
import { prefillChat, sendToChat } from "../events";

const RECOMMEND = "Consigliami lo stile grafico più adatto a questa storia, in base ai personaggi, ai luoghi e all'atmosfera.";

/**
 * Sezione Stile grafico, costruita come la scheda di un personaggio: l'immagine
 * dello stile in primo piano, i preset in colonna come le versioni, le prove
 * come il guardaroba. Va scelto prima dei personaggi; si rifinisce con la chat.
 */
export function StylePage() {
  const { pid, sid } = useParams() as { pid: string; sid: string };
  const qc = useQueryClient();
  const story = useStory(sid, (v) => busy(v.story.styleSamples.status));
  const presets = useStylePresets();
  const bible = useStoryBible(sid).data;
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [changed, setChanged] = useState(false);
  const [menu, setMenu] = useState(false);
  const [zoom, setZoom] = useState<{ src: string; label: string }>();
  const refresh = () => qc.invalidateQueries({ queryKey: ["story", sid] });
  const run = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn(), onSuccess: refresh });

  const s = story.data?.story;
  const chat = (
    <ChatPanel
      ctx={{ projectId: pid, storyId: sid, section: "style" }}
      variant="float"
      suggestions={
        s?.style
          ? ["Rendilo più ", "Colori più caldi", "Più contrasto e ombre nette", "Prova con una scena: "]
          : ["Consigliami lo stile grafico più adatto a questa storia", "Voglio uno stile grafico così: "]
      }
    />
  );
  if (!s) return <SectionLoading title="Stile grafico" error={story.error} />;

  const style = s.style;
  const drawn = s.characters.filter((c) => c.sheet.candidates.length > 0).length;
  const choose = async (p: StylePreset) => {
    if (style?.preset === p.id) return;
    if (style && !(await confirmImpact(sid, { type: "style-preset", presetId: p.id }, { title: `Passare allo stile «${p.label}»?`, confirmLabel: "Cambia stile" }))) return;
    run.mutate(async () => {
      await api<Style>("POST", `/stories/${sid}/style/preset`, { presetId: p.id });
      if (style && drawn > 0) setChanged(true);
    });
  };
  const fromLibrary = (
    <>
      <button type="button" onClick={() => sendToChat(RECOMMEND)} className={headerButtonClass}>
        Consigliami uno stile
      </button>
      <button type="button" onClick={() => setLibraryOpen((o) => !o)} className={headerButtonClass}>
        Dalla libreria
      </button>
    </>
  );
  const library = libraryOpen && <LibraryPicker kind="style" storyId={sid} onClose={() => setLibraryOpen(false)} onUsed={refresh} />;
  // la visibilità (progetto o solo storia) sta in alto, con ScopeSwitch: qui resta solo l'invito a portare la storia nel progetto
  const bibleBar = bible?.available && !bible.isBible && !bible.enabled && <BibleBar pid={pid} sid={sid} section="style" />;

  // ancora nessuno stile: i preset in griglia, come le card dei personaggi
  if (!style) {
    return (
      <SectionLayout title="Stile grafico" actions={fromLibrary} chat={chat}>
        {bibleBar}
        <p className="mb-6 max-w-2xl text-base leading-relaxed text-zinc-600 dark:text-zinc-400">
          Scegli lo stile prima dei personaggi: ogni immagine della storia lo segue. Parti da un preset e rifiniscilo con la chat.
          {bible?.enabled && !bible.isBible && bible.style?.inherit && " Varrà anche per le altre storie del progetto."}
        </p>
        {library}
        <div className="grid grid-cols-2 gap-5 md:grid-cols-3 xl:grid-cols-4">
          <button type="button" onClick={() => sendToChat(RECOMMEND)} className="group block text-left">
            <div className="flex aspect-[4/5] flex-col items-center justify-center gap-3 rounded-2xl bg-accent-soft p-5 text-center ring-1 ring-zinc-200 transition group-hover:ring-2 group-hover:ring-accent dark:bg-orange-950 dark:ring-zinc-800">
              <span className="text-4xl leading-none text-accent">✦</span>
              <span className="text-sm font-medium text-accent">Chiedi all'agent</span>
            </div>
            <p className="mt-2 font-medium">Consigliami tu</p>
            <p className="text-xs leading-relaxed text-zinc-500">L'agent guarda personaggi, luoghi e atmosfera della storia e ti propone lo stile più adatto.</p>
          </button>
          {presets.data?.map((p) => (
            <button key={p.id} type="button" disabled={run.isPending} onClick={() => choose(p)} className="group block text-left disabled:opacity-60">
              <div className="aspect-[4/5] overflow-hidden rounded-2xl ring-1 ring-zinc-200 transition group-hover:ring-2 group-hover:ring-accent dark:ring-zinc-800">
                <PresetArt id={p.id} />
              </div>
              <p className="mt-2 font-medium">{p.label}</p>
              <p className="text-xs leading-relaxed text-zinc-500">{p.description}</p>
            </button>
          ))}
          <StyleAddCard sid={sid} what="style" label="Uno stile tutto mio" prompt="Voglio uno stile grafico così: " className="aspect-[4/5]" />
        </div>
        <ErrorNote error={run.error ?? presets.error} />
      </SectionLayout>
    );
  }

  const preset = presets.data?.find((p) => p.id === style.preset);
  const samples = [...s.styleSamples.candidates].reverse();
  const cover = coverOf(s.styleSamples);
  const drawing = busy(s.styleSamples.status);
  const sample = () => run.mutate(() => api("POST", `/stories/${sid}/style/samples`, {}));
  const zoomOn = (v: ImageVersion) => setZoom({ src: storyImage(sid, v.file, 2048), label: `${style.name} · prova di stile` });

  return (
    <SectionLayout
      title="Stile grafico"
      actions={
        <>
          <ScopeSwitch pid={pid} sid={sid} what="style" />
          {fromLibrary}
        </>
      }
      chat={chat}
    >
      {bibleBar}
      {library}
      {changed && drawn > 0 && (
        <Notice title={drawn === 1 ? "Un personaggio è ancora disegnato nello stile di prima" : `${drawn} personaggi sono ancora disegnati nello stile di prima`}>
          <button type="button" onClick={() => prefillChat("Ridisegna tutti i personaggi nel nuovo stile, tenendoli uguali")} className="font-medium text-accent hover:underline">
            Ridisegnali nel nuovo stile
          </button>
        </Notice>
      )}

      <div className="space-y-10">
        <div className="grid gap-8 md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,22rem)_minmax(0,1fr)_auto]">
          <div className="relative aspect-[4/5] overflow-hidden rounded-2xl bg-zinc-100 ring-1 ring-zinc-200 dark:bg-zinc-800 dark:ring-zinc-800">
            {cover ? (
              <button type="button" onClick={() => zoomOn(cover)} aria-label="Ingrandisci l'immagine dello stile" className="block size-full">
                <StoryImage storyId={sid} file={cover.file} max={1000} alt={style.name} className={cx("size-full object-cover", drawing && "opacity-40 blur-[1px]")} />
              </button>
            ) : (
              // stile tutto suo, ancora senza immagini: il + chiede alla chat di disegnarne una
              <PresetArt id={style.preset}>
                {!drawing && <AskImage prompt={`Crea l'immagine dello stile grafico «${style.name}»: disegna una scena che ne mostri bene tratto, colori e atmosfera.`} label="Crea l'immagine dello stile" />}
              </PresetArt>
            )}
            {drawing && <DrawingEffect hasImage={Boolean(cover || style.preset)} label="Faccio una prova…" />}
          </div>

          <aside className="space-y-5 text-sm">
            <div className="space-y-2">
              <p className="text-2xl font-semibold tracking-tight">{style.name}</p>
              {preset ? (
                <p className="text-base leading-relaxed">{preset.description}</p>
              ) : (
                <AskChat prompt="Descrivimi lo stile grafico in due righe">Com'è questo stile? Chiedilo alla chat.</AskChat>
              )}
              {style.palette && <p className="leading-relaxed text-zinc-600 italic dark:text-zinc-400">Colori: {style.palette}</p>}
            </div>

            <div>
              <p className="mb-2 text-xs text-zinc-500">Prove di stile</p>
              <div className="flex flex-wrap gap-2">
                {drawing && <div className="size-16 animate-pulse rounded-lg bg-accent-soft ring-1 ring-zinc-200 dark:bg-orange-950 dark:ring-zinc-800" />}
                {samples.slice(0, 7).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => zoomOn(v)}
                    className={cx("size-16 overflow-hidden rounded-lg ring-1 transition hover:ring-2 hover:ring-accent", v.id === cover?.id ? "ring-2 ring-accent" : "ring-zinc-200 dark:ring-zinc-800")}
                  >
                    <StoryImage storyId={sid} file={v.file} max={200} alt="" className="size-full object-cover" />
                  </button>
                ))}
                <button
                  type="button"
                  disabled={drawing || run.isPending}
                  onClick={sample}
                  className="flex size-16 items-center justify-center rounded-lg border-2 border-dashed border-zinc-300 text-xl text-zinc-400 hover:border-accent hover:text-accent disabled:opacity-50 dark:border-zinc-700"
                  aria-label="Fai una prova"
                  title="Fai una prova"
                >
                  +
                </button>
              </div>
              <p className="mt-2 text-xs text-zinc-400">Il + disegna una vignetta d'esempio a bassa qualità, per vedere come rende lo stile.</p>
            </div>

            <div className="relative">
              <button type="button" onClick={() => setMenu((m) => !m)} className="rounded-lg px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
                Altro…
              </button>
              {menu && (
                <div className="absolute left-0 z-10 mt-1 w-56 rounded-xl bg-white p-1 text-sm shadow-xl ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-700">
                  <MenuItem onClick={() => (setMenu(false), run.mutate(() => api("POST", "/library/publish", { storyId: sid, kind: "style" })))}>
                    {s.templateRefs.style ? "Pubblica una nuova versione nella libreria" : "Pubblica nella libreria"}
                  </MenuItem>
                  {s.templateRefs.style && (
                    <MenuItem
                      onClick={() =>
                        (setMenu(false),
                        void askConfirm({ title: "Riprendere l'ultima versione dal template?", message: "Lo stile di questa storia verrà sostituito.", confirmLabel: "Aggiorna", danger: true }).then(
                          (ok) => ok && run.mutate(() => api("POST", "/library/update", { storyId: sid, kind: "style" })),
                        ))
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

          <section className="md:col-span-2 xl:col-span-1">
            <p className="mb-2 text-xs tracking-wide text-zinc-400 uppercase">Preset</p>
            <div className="-m-1 flex gap-3 overflow-x-auto p-1 xl:grid xl:grid-cols-2 xl:overflow-x-visible">
              {presets.data?.map((p) => {
                const active = style.preset === p.id;
                return (
                  <button key={p.id} type="button" disabled={run.isPending} title={p.description} onClick={() => choose(p)} className="group w-24 shrink-0 text-center disabled:opacity-60 xl:w-20">
                    <div className={cx("aspect-[4/5] overflow-hidden rounded-xl ring-2 transition", active ? "ring-accent" : "ring-transparent group-hover:ring-zinc-300")}>
                      <PresetArt id={p.id} />
                    </div>
                    <span className={cx("mt-1 block text-[11px]", active ? "font-medium text-accent" : "text-zinc-500")}>{p.label}</span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        <section>
          <SectionHeading title="Prove" hint="vignette d'esempio a bassa qualità · tocca per ingrandire" />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {drawing && (
              <div className={cx(cardClass, "relative aspect-[4/3]")}>
                <DrawingEffect hasImage={false} label="Faccio una prova…" />
              </div>
            )}
            {samples.map((v) => (
              <div key={v.id} className={cx(cardClass, "group relative")}>
                <button type="button" onClick={() => zoomOn(v)} aria-label="Ingrandisci la prova" className="block w-full">
                  <StoryImage storyId={sid} file={v.file} max={900} alt="Prova di stile" className="aspect-[4/3] w-full object-cover" />
                </button>
                {v.id === cover?.id && (
                  <span className="absolute top-2 left-2 flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-white shadow-sm">
                    <Icon d={ICON.star} filled /> immagine dello stile
                  </span>
                )}
                {v.id !== cover?.id && (
                  <OverlayActions>
                    <OverlayButton label="Usala come immagine dello stile" disabled={run.isPending} onClick={() => run.mutate(() => api("POST", `/stories/${sid}/style/samples/${v.id}/approve`, {}))}>
                      <Icon d={ICON.star} />
                    </OverlayButton>
                  </OverlayActions>
                )}
              </div>
            ))}
            <button
              type="button"
              disabled={drawing || run.isPending}
              onClick={sample}
              className="flex aspect-[4/3] flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-zinc-300 text-sm text-zinc-500 transition hover:border-accent hover:text-accent disabled:opacity-50 dark:border-zinc-700"
            >
              <span className="text-2xl leading-none">+</span>
              Fai una prova
            </button>
          </div>
        </section>
      </div>

      {zoom && <Lightbox {...zoom} onClose={() => setZoom(undefined)} />}
    </SectionLayout>
  );
}
