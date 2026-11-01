import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useParams } from "react-router";
import { api, coverOf, storyImage, type NarrativeStyle, type Story } from "../api";
import { BibleBar, useStoryBible } from "../components/BibleBar";
import { ChatPanel } from "../components/ChatPanel";
import { LibraryPicker } from "../components/LibraryPicker";
import { Lightbox } from "../components/Lightbox";
import { SectionLayout } from "../components/Shell";
import { AskChat, AskImage, busy, cardClass, DeleteButton, DrawingEffect, headerButtonClass, Icon, ICON, MenuItem, SectionLoading, useStory } from "../components/section";
import { ScopeSwitch } from "../components/ScopeSwitch";
import { StoryImage } from "../components/StoryImage";
import { NarrativeArt, useNarrativePresets, type NarrativePreset } from "../components/NarrativePresets";
import { askConfirm } from "../components/ConfirmDialog";
import { cx, ErrorNote } from "../components/ui";
import { prefillChat } from "../events";

/**
 * Sezione Stile narrativo, costruita come lo Stile grafico: senza stile, gli
 * stili proposti in card illustrate; scelto uno, viene copiato nella storia e
 * resta solo lui, da rifinire con la chat. Per cambiarlo si toglie col cestino
 * in alto e si torna agli stili proposti.
 */

const TITLE = "Stile narrativo";
const RECOMMEND = "Consigliami lo stile narrativo più adatto a questa storia, in base a trama, personaggi, pubblico e atmosfera.";
const NEW_RECOMMEND = "Creami un nuovo stile narrativo su misura per questa storia: consigliami tu come dovrebbe essere.";
const NEW_OWN = "Crea un nuovo stile narrativo: ";

const FIELDS: { key: "voice" | "tone" | "pacing" | "dialogue"; label: string; ask: string }[] = [
  { key: "voice", label: "Voce", ask: "Definisci la voce narrante: " },
  { key: "tone", label: "Tono", ask: "Definisci il tono della storia: " },
  { key: "pacing", label: "Ritmo", ask: "Definisci il ritmo del racconto: " },
  { key: "dialogue", label: "Dialoghi", ask: "Definisci come parlano i personaggi: " },
];

/** Lo stile narrativo ha almeno un campo scritto. */
const hasContent = (n?: NarrativeStyle) => Boolean(n && (n.voice || n.tone || n.pacing || n.dialogue || n.rules.length || n.examples.length));

export function NarrativePage() {
  const { pid, sid } = useParams() as { pid: string; sid: string };
  const qc = useQueryClient();
  const story = useStory(sid, (v) => busy(v.story.narrativeImage.status));
  const presets = useNarrativePresets();
  const bible = useStoryBible(sid);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ["story", sid] });
  const run = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn(), onSuccess: refresh });

  const s = story.data?.story;
  if (!s || !presets.data) return <SectionLoading title={TITLE} error={story.error ?? presets.error} />;

  const n = hasContent(s.narrativeStyle) ? s.narrativeStyle : undefined;
  const chat = (
    <ChatPanel
      ctx={{ projectId: pid, storyId: sid, section: "narrative" }}
      variant="float"
      suggestions={
        n
          ? ["Rendilo più ", "Più ironico", "Dialoghi più asciutti", "Aggiungi una regola: "]
          : ["Consigliami lo stile narrativo più adatto a questa storia", "Voglio uno stile narrativo così: "]
      }
    />
  );
  const name = n && (n.name || presets.data.find((p) => p.id === n.preset)?.label || "Il tuo stile");
  const remove = () =>
    void askConfirm({
      title: `Togliere «${name}»?`,
      message:
        s.kind === "bible"
          ? "Lo stile narrativo viene tolto dal progetto e dalle storie che lo seguono. Torni agli stili proposti per sceglierne un altro."
          : "Torni agli stili proposti per sceglierne un altro. Le modifiche fatte a questo stile si perdono (pubblicalo nella libreria da Altro… se vuoi tenerlo).",
      confirmLabel: "Togli lo stile",
      danger: true,
    }).then((ok) => ok && run.mutate(() => api("DELETE", `/stories/${sid}/narrative`)));
  const actions = n ? (
    <>
      <ScopeSwitch pid={pid} sid={sid} what="narrative" />
      <DeleteButton onClick={remove} pending={run.isPending} title="Togli lo stile narrativo" />
    </>
  ) : (
    <>
      <button type="button" onClick={() => prefillChat(RECOMMEND)} className={headerButtonClass}>
        Consigliami uno stile
      </button>
      <button type="button" onClick={() => setLibraryOpen((o) => !o)} className={headerButtonClass}>
        Dalla libreria
      </button>
    </>
  );

  return (
    <SectionLayout title={TITLE} actions={actions} chat={chat}>
      {bible.data?.available && !bible.data.isBible && !bible.data.enabled && <BibleBar pid={pid} sid={sid} section="narrative" />}
      {libraryOpen && <LibraryPicker kind="narrative" storyId={sid} onClose={() => setLibraryOpen(false)} onUsed={refresh} />}
      <ErrorNote error={run.error} />
      {n ? (
        <InUse sid={sid} story={s} n={n} name={name!} presets={presets.data} run={run.mutate} />
      ) : (
        <Choose sid={sid} sharedWithProject={Boolean(bible.data?.enabled && !bible.data.isBible && bible.data.narrative?.inherit)} presets={presets.data} pending={run.isPending} onChoose={(p) => run.mutate(() => api("POST", `/stories/${sid}/narrative/preset`, { presetId: p.id }))} />
      )}
    </SectionLayout>
  );
}

/** Ancora nessuno stile: le card illustrate, un clic copia lo stile nella storia. */
function Choose({ sid, sharedWithProject, presets, pending, onChoose }: { sid: string; sharedWithProject: boolean; presets: NarrativePreset[]; pending: boolean; onChoose: (p: NarrativePreset) => void }) {
  return (
    <>
      <p className="mb-6 max-w-2xl text-base leading-relaxed text-zinc-600 dark:text-zinc-400">
        Come suonano didascalie e nuvolette: chi racconta, con che tono, a che ritmo. Scegli uno stile: viene copiato nella storia e lo rifinisci con la chat.
        {sharedWithProject && " Varrà anche per le altre storie del progetto."}
      </p>
      <div className="grid grid-cols-2 gap-5 md:grid-cols-3 xl:grid-cols-4">
        {presets.map((p) => (
          <button key={p.id} type="button" disabled={pending} title={p.description} onClick={() => onChoose(p)} className="group block text-left disabled:opacity-60">
            <div className="aspect-[4/5] overflow-hidden rounded-2xl ring-1 ring-zinc-200 transition group-hover:ring-2 group-hover:ring-accent dark:ring-zinc-800">
              <NarrativeArt id={p.id} presets={presets} className="transition duration-300 group-hover:scale-105" />
            </div>
            <p className="mt-2 font-medium">{p.label}</p>
          </button>
        ))}
        <div>
          <NewStyleCard sid={sid} />
          <p className="mt-2 font-medium">Costruisci un nuovo stile</p>
        </div>
      </div>
    </>
  );
}

/**
 * "+" grande come le altre card: passandoci sopra si divide in due, "Consigliami
 * lo stile" e "Crea un nuovo stile". Entrambi scrivono solo la richiesta nella
 * chat, da completare e inviare. Se il progetto ha uno stile narrativo che la
 * storia non segue, c'è anche "Usa quello del progetto".
 */
function NewStyleCard({ sid }: { sid: string }) {
  const qc = useQueryClient();
  const bible = useStoryBible(sid).data;
  const [split, setSplit] = useState(false);
  const inherit = useMutation({
    mutationFn: () => api("POST", `/stories/${sid}/bible/inherit`, { what: "narrative", inherit: true }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["story", sid] }),
  });
  const st = bible?.available && !bible.isBible ? bible.narrative : undefined;
  const fromProject = Boolean(st && !st.inherit && st.project);
  const half = "flex flex-1 flex-col items-center justify-center gap-1 px-3 text-center transition hover:bg-accent-soft hover:text-accent dark:hover:bg-orange-950";
  const ask = (text: string) => (setSplit(false), prefillChat(text));
  return (
    <div
      onMouseEnter={() => setSplit(true)}
      onMouseLeave={() => setSplit(false)}
      className={cx(
        "flex aspect-[4/5] w-full flex-col overflow-hidden rounded-2xl border-2 border-dashed text-sm text-zinc-500 transition",
        split ? "border-accent" : "border-zinc-300 dark:border-zinc-700",
      )}
    >
      {split ? (
        <>
          <button type="button" onClick={() => ask(NEW_RECOMMEND)} className={half}>
            <span className="text-2xl leading-none">✦</span>
            <span className="font-medium">Consigliami lo stile</span>
          </button>
          <div className="mx-4 border-t-2 border-dashed border-accent/50" />
          <button type="button" onClick={() => ask(NEW_OWN)} className={half}>
            <span className="text-2xl leading-none">✎</span>
            <span className="font-medium">Crea un nuovo stile</span>
          </button>
          {fromProject && (
            <>
              <div className="mx-4 border-t-2 border-dashed border-accent/50" />
              <button
                type="button"
                disabled={inherit.isPending}
                onClick={() => void askConfirm({ title: "Usare lo stile narrativo del progetto?", message: "Da qui in poi la storia segue lo stile del progetto.", confirmLabel: "Usa quello del progetto" }).then((ok) => ok && inherit.mutate())}
                className={half}
              >
                <span className="text-2xl leading-none">↓</span>
                <span className="font-medium">Usa quello del progetto</span>
              </button>
            </>
          )}
        </>
      ) : (
        <button type="button" onClick={() => setSplit(true)} className="flex flex-1 flex-col items-center justify-center gap-2">
          <span className="text-3xl leading-none">+</span>
          Nuovo stile
        </button>
      )}
      <ErrorNote error={inherit.error} />
    </div>
  );
}

/**
 * Stile scelto: solo lui, con l'immagine e i campi da rifinire con la chat.
 * L'immagine è quella disegnata per lo stile, se c'è, altrimenti quella dello
 * stile proposto; uno stile tutto suo senza immagine ha il + per chiederla alla chat.
 */
function InUse({ sid, story, n, name, presets, run }: { sid: string; story: Story; n: NarrativeStyle; name: string; presets: NarrativePreset[]; run: (fn: () => Promise<unknown>) => void }) {
  const [menu, setMenu] = useState(false);
  const [zoom, setZoom] = useState(false);
  const preset = presets.find((p) => p.id === n.preset);
  const fromTemplate = story.templateRefs.narrative;
  const image = coverOf(story.narrativeImage);
  const drawing = busy(story.narrativeImage.status);

  return (
    <div className="grid gap-8 md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
      <div className="relative aspect-[4/5] self-start overflow-hidden rounded-2xl ring-1 ring-zinc-200 dark:ring-zinc-800">
        {image ? (
          <button type="button" onClick={() => setZoom(true)} aria-label="Ingrandisci l'immagine dello stile" className="block size-full">
            <StoryImage storyId={sid} file={image.file} max={1000} alt={name} className={cx("size-full object-cover", drawing && "opacity-40 blur-[1px]")} />
          </button>
        ) : (
          <NarrativeArt id={n.preset} presets={presets}>
            {!drawing && <AskImage prompt={`Crea l'immagine dello stile narrativo «${name}»: una scena che ne trasmetta il tono e l'atmosfera.`} label="Crea l'immagine dello stile" />}
          </NarrativeArt>
        )}
        {drawing && <DrawingEffect hasImage={Boolean(image || preset)} label="Disegno l'immagine…" />}
      </div>
      {zoom && image && <Lightbox src={storyImage(sid, image.file, 2048)} label={`${name} · stile narrativo`} onClose={() => setZoom(false)} />}

      <div className="space-y-6">
        <div className="space-y-2">
          <p className="text-2xl font-semibold tracking-tight">{name}</p>
          {preset && <p className="max-w-2xl text-base leading-relaxed text-zinc-600 dark:text-zinc-400">{preset.description}</p>}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <div className="relative">
              <button type="button" onClick={() => setMenu((m) => !m)} className="rounded-lg px-2 py-1.5 text-sm text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
                Altro…
              </button>
              {menu && (
                <div className="absolute left-0 z-10 mt-1 w-64 rounded-xl bg-white p-1 text-sm shadow-xl ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-700">
                  <MenuItem onClick={() => (setMenu(false), run(() => api("POST", "/library/publish", { storyId: sid, kind: "narrative" })))}>
                    {fromTemplate ? "Pubblica una nuova versione nella libreria" : "Pubblica nella libreria"}
                  </MenuItem>
                  {fromTemplate && (
                    <MenuItem
                      onClick={() =>
                        (setMenu(false),
                        void askConfirm({ title: "Riprendere l'ultima versione dal template?", message: "Le modifiche fatte qui verranno sostituite.", confirmLabel: "Aggiorna", danger: true }).then(
                          (ok) => ok && run(() => api("POST", "/library/update", { storyId: sid, kind: "narrative" })),
                        ))
                      }
                    >
                      Aggiorna dal template
                    </MenuItem>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {FIELDS.map((f) => (
            <div key={f.key} className={cx(cardClass, "space-y-2 p-5")}>
              <p className="text-sm font-semibold">{f.label}</p>
              {n[f.key] ? (
                <p className="text-base leading-relaxed">{n[f.key]}</p>
              ) : (
                <AskChat prompt={f.ask}>
                  <span className="text-sm">Non ancora definito: chiedilo alla chat.</span>
                </AskChat>
              )}
            </div>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className={cx(cardClass, "space-y-3 p-5")}>
            <p className="text-sm font-semibold">Regole</p>
            {n.rules.length ? (
              <ul className="space-y-2 text-sm leading-relaxed">
                {n.rules.map((r, i) => (
                  <li key={i} className="flex gap-2">
                    <Icon d={ICON.check} className="mt-0.5 size-4 shrink-0 text-accent" />
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <AskChat prompt="Aggiungi una regola: ">
                <span className="text-sm">Nessuna regola: aggiungine una con la chat.</span>
              </AskChat>
            )}
          </div>
          <div className={cx(cardClass, "space-y-3 p-5")}>
            <p className="text-sm font-semibold">Come suona</p>
            {n.examples.length ? (
              <div className="space-y-3">
                {n.examples.map((e, i) => (
                  <Caption key={i} text={e} />
                ))}
              </div>
            ) : (
              <AskChat prompt="Scrivi un paio di brani d'esempio in questo stile">
                <span className="text-sm">Nessun esempio: chiedine uno alla chat.</span>
              </AskChat>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Testo nello stile di una didascalia di fumetto. */
function Caption({ text, className }: { text: string; className?: string }) {
  return (
    <p
      className={cx(
        "rounded-md bg-amber-50 px-4 py-3 text-sm leading-relaxed whitespace-pre-line text-zinc-800 shadow-[2px_2px_0_0] shadow-zinc-800/80 ring-1 ring-zinc-800/80 dark:bg-amber-950/40 dark:text-zinc-100 dark:shadow-zinc-300/40 dark:ring-zinc-300/40",
        className,
      )}
    >
      {text}
    </p>
  );
}
