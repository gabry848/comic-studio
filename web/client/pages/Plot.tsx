import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { api, coverOf, storyImage, type Story } from "../api";
import { ChatPanel } from "../components/ChatPanel";
import { Lightbox } from "../components/Lightbox";
import { SectionLayout } from "../components/Shell";
import { StoryImage } from "../components/StoryImage";
import { AskChat, cardClass, ChatAddCard, ChatChips, Icon, ICON, SectionHeading, SectionLoading, useStory } from "../components/section";
import { askConfirm } from "../components/ConfirmDialog";
import { Badge, cx, ErrorNote } from "../components/ui";
import { prefillChat, sendToChat } from "../events";

/**
 * Sezione Trama: titolo, trama scelta e sinossi in alto; sotto le trame
 * proposte (i pitch, in card brevi con i voti della revisione) e la
 * sceneggiatura in sola lettura, tavola per tavola. Una trama si apre nel suo
 * dettaglio: riassunto, scaletta a blocchi, personaggi, colpo di scena.
 * Si scrive tutto parlando con la chat; qui restano i gesti piccoli.
 */

type Pitch = Story["pitches"][number];
type Panel = Story["panels"][number];

const TITLE = "Trama";

/** Fasi della storia in italiano (come nella pagina del progetto). */
const PHASE: Record<Story["phase"], string> = {
  pitching: "soggetti",
  scripting: "sceneggiatura",
  design: "design",
  storyboard: "storyboard",
  production: "produzione",
  lettering: "lettering",
  done: "finita",
};

const SCORE_LABEL: Record<keyof NonNullable<Pitch["review"]>["scores"], string> = {
  originality: "originalità",
  coherence: "coerenza",
  visual: "resa visiva",
  emotion: "emozione",
};

export function PlotPage() {
  const { pid, sid, pitchId } = useParams() as { pid: string; sid: string; pitchId?: string };
  const qc = useQueryClient();
  const story = useStory(sid);
  const refresh = () => qc.invalidateQueries({ queryKey: ["story", sid] });
  const run = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn(), onSuccess: refresh });
  const [zoom, setZoom] = useState<{ src: string; label: string }>();

  const s = story.data?.story;
  if (!s) return <SectionLoading title={TITLE} error={story.error} />;

  const open = s.pitches.find((p) => p.id === pitchId);
  const chat = <ChatPanel ctx={{ projectId: pid, storyId: sid, section: "plot", entityKind: open ? "pitch" : undefined, entityId: open?.id }} variant="float" />;
  const selected = s.pitches.find((p) => p.id === s.selectedPitchId);
  // con la revisione fatta, in ordine di classifica; il soggetto scelto sempre per primo
  const pitches = [...s.pitches].sort((a, b) => Number(b.id === s.selectedPitchId) - Number(a.id === s.selectedPitchId) || (a.review?.rank ?? 99) - (b.review?.rank ?? 99));
  const cover = coverOf(s.cover);
  const covers = [...s.cover.candidates].reverse();

  const choose = async (p: Pitch) => {
    const ok = await askConfirm(
      selected
        ? {
            title: `Cambiare trama e passare a «${p.title}»?`,
            message: s.panels.length ? "La sceneggiatura attuale resta, ma potrebbe non corrispondere più alla trama." : undefined,
            confirmLabel: "Cambia trama",
          }
        : { title: `Scegliere «${p.title}» come trama della storia?`, confirmLabel: "Scegli questa trama" },
    );
    if (ok) run.mutate(() => api("POST", `/stories/${sid}/pitches/select`, { pitchId: p.id }));
  };

  if (open) {
    const back = (
      <Link to={`/p/${pid}/s/${sid}/plot`} className="rounded-lg px-2 py-1 text-sm text-zinc-500 hover:bg-zinc-100 hover:text-ink dark:hover:bg-zinc-800">
        ← Tutte le trame
      </Link>
    );
    return (
      <SectionLayout title={TITLE} actions={back} chat={chat}>
        <ErrorNote error={run.error} />
        <PitchDetail p={open} chosen={open.id === s.selectedPitchId} disabled={run.isPending} onChoose={() => choose(open)} />
      </SectionLayout>
    );
  }

  return (
    <SectionLayout title={TITLE} chat={chat}>
      <ErrorNote error={run.error} />

      <div className={cx("mb-12 grid gap-8", cover && "md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]")}>
        {cover && (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setZoom({ src: storyImage(sid, cover.file, 2048), label: `${s.title} · copertina` })}
              className="block w-full overflow-hidden rounded-2xl ring-1 ring-zinc-200 transition hover:ring-2 hover:ring-accent dark:ring-zinc-800"
            >
              <StoryImage storyId={sid} file={cover.file} max={900} alt={`Copertina di ${s.title}`} className="aspect-[2/3] w-full bg-ink object-contain" />
            </button>
            {covers.length > 1 && (
              <div className="-m-1 flex gap-2 overflow-x-auto p-1">
                {covers.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    disabled={run.isPending}
                    title={v.id === s.cover.approvedId ? "Copertina in uso" : "Usa questa copertina"}
                    onClick={() => v.id !== s.cover.approvedId && run.mutate(() => api("POST", `/stories/${sid}/cover/${v.id}/approve`))}
                    className={cx("w-14 shrink-0 overflow-hidden rounded-lg ring-2 transition", v.id === s.cover.approvedId ? "ring-accent" : "ring-transparent hover:ring-zinc-300")}
                  >
                    <StoryImage storyId={sid} file={v.file} max={200} alt="" className="aspect-[2/3] w-full bg-ink object-contain" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <aside className="max-w-3xl space-y-5 text-sm">
          <div className="space-y-2">
            <p className="text-xs tracking-wide text-zinc-400 uppercase">
              Fase · {PHASE[s.phase] ?? s.phase}
              {selected?.genre ? ` · ${selected.genre}` : ""}
            </p>
            <p className="text-2xl font-semibold tracking-tight">{s.title}</p>
            {selected && <p className="text-base leading-relaxed text-zinc-600 italic dark:text-zinc-400">{selected.logline}</p>}
          </div>
          <div className="space-y-2">
            <p className="text-xs tracking-wide text-zinc-400 uppercase">Sinossi</p>
            {s.synopsis ? (
              <p className="text-base leading-relaxed whitespace-pre-line">{s.synopsis}</p>
            ) : (
              <AskChat prompt={selected ? "Scrivi la sinossi della storia" : "Proponimi 3 trame"}>
                {selected ? "Ancora nessuna sinossi: chiedila alla chat." : "Ancora nessuna trama: fatti proporre qualche trama dalla chat."}
              </AskChat>
            )}
          </div>
          <ChatChips
            items={
              selected
                ? ["Rendi il finale più forte", s.panels.length ? "Riscrivi la sceneggiatura: " : "Scrivi la sceneggiatura", "Cambia il titolo: ", "Aggiungi un colpo di scena"]
                : ["Proponimi 3 trame", "Voglio una storia su ", "Valuta le trame e dimmi la migliore"]
            }
          />
        </aside>
      </div>

      <section className="mb-12">
        <SectionHeading title="Trame" hint={selected ? "quella scelta guida la sceneggiatura · apri una trama per i dettagli" : "aprine una per leggerla tutta e sceglierla"} />
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {pitches.map((p) => (
            <PitchCard key={p.id} p={p} chosen={p.id === s.selectedPitchId} to={`/p/${pid}/s/${sid}/plot/${p.id}`} />
          ))}
          <ChatAddCard label={pitches.length ? "Altre trame" : "Proponimi 3 trame"} prompt={pitches.length ? "Proponimi altre 3 trame" : "Proponimi 3 trame"} className="min-h-48" />
        </div>
      </section>

      <section>
        <SectionHeading title="Sceneggiatura" hint={s.panels.length ? `${new Set(s.panels.map((x) => x.page)).size} tavole · ${s.panels.length} vignette · solo lettura` : undefined} />
        {s.panels.length ? (
          <Script story={s} />
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-zinc-400">{selected ? "Ancora nessuna sceneggiatura: la scrive la chat, tavola per tavola." : "La sceneggiatura arriva dopo la scelta della trama."}</p>
            {selected && <ChatChips items={["Scrivi la sceneggiatura", "Scrivi la sceneggiatura in "]} />}
          </div>
        )}
      </section>

      {zoom && <Lightbox {...zoom} onClose={() => setZoom(undefined)} />}
    </SectionLayout>
  );
}

/** Card breve di una trama: titolo, frase di lancio e voti; si apre nel dettaglio. */
function PitchCard({ p, chosen, to }: { p: Pitch; chosen: boolean; to: string }) {
  return (
    <Link to={to} className={cx(cardClass, "group flex flex-col transition hover:ring-2 hover:ring-accent dark:hover:ring-accent", chosen && "ring-2 ring-accent dark:ring-accent")}>
      <div className="space-y-3 p-5">
        <div className="flex items-start gap-2">
          <p className="mr-auto text-lg font-semibold leading-snug">{p.title}</p>
          {chosen && (
            <span className="flex shrink-0 items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-white">
              <Icon d={ICON.check} /> scelta
            </span>
          )}
          {p.review && <Badge tone={p.review.rank === 1 ? "accent" : "neutral"}>#{p.review.rank}</Badge>}
        </div>
        {(p.genre || p.tone) && <p className="text-xs tracking-wide text-zinc-400 uppercase">{[p.genre, p.tone].filter(Boolean).join(" · ")}</p>}
        <p className="text-base leading-relaxed">{p.logline}</p>
      </div>
      <div className="mt-auto border-t border-zinc-100 p-5 dark:border-zinc-800">
        {p.review ? <Scores review={p.review} /> : <p className="text-xs text-zinc-400">Non ancora valutata</p>}
        <p className="mt-3 text-xs text-zinc-400 group-hover:text-accent">Apri la trama →</p>
      </div>
    </Link>
  );
}

function Scores({ review }: { review: NonNullable<Pitch["review"]> }) {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
      {(Object.keys(SCORE_LABEL) as (keyof typeof SCORE_LABEL)[]).map((k) => (
        <div key={k}>
          <div className="flex justify-between text-[11px] text-zinc-500">
            <span>{SCORE_LABEL[k]}</span>
            <span>{review.scores[k]}</span>
          </div>
          <div className="h-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
            <div className="h-full rounded-full bg-accent" style={{ width: `${review.scores[k] * 10}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Link "Modifica" accanto a un titolo: precompila la chat sulla parte da cambiare. */
function EditInChat({ prompt }: { prompt: string }) {
  return (
    <button type="button" onClick={() => prefillChat(prompt)} className="text-xs text-zinc-400 hover:text-accent">
      Modifica con la chat
    </button>
  );
}

/** Dettaglio di una trama: riassunto e scaletta a blocchi a sinistra, voti, personaggi e colpo di scena a destra. */
function PitchDetail({ p, chosen, disabled, onChoose }: { p: Pitch; chosen: boolean; disabled: boolean; onChoose: () => void }) {
  const r = p.review;
  return (
    <div className="space-y-10">
      <header className="max-w-3xl space-y-3">
        <p className="text-xs tracking-wide text-zinc-400 uppercase">
          {[p.genre, p.tone].filter(Boolean).join(" · ") || "Trama"}
          {r ? ` · #${r.rank} in classifica` : ""}
        </p>
        <h2 className="text-3xl font-semibold tracking-tight">{p.title}</h2>
        <p className="text-lg leading-relaxed text-zinc-600 italic dark:text-zinc-300">{p.logline}</p>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          {chosen ? (
            <span className="flex items-center gap-1 rounded-full bg-accent px-3 py-1 text-xs font-medium text-white">
              <Icon d={ICON.check} /> Trama scelta per la storia
            </span>
          ) : (
            <button type="button" disabled={disabled} onClick={onChoose} className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50">
              Scegli questa trama
            </button>
          )}
        </div>
        <ChatChips items={["Rendi il finale più forte", "Aggiungi un colpo di scena a metà", "Dai più spazio a ", "Cambia il tono: "]} />
      </header>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
        <div className="space-y-10">
          <section>
            <SectionHeading title="Riassunto">
              <EditInChat prompt="Cambia il riassunto: " />
            </SectionHeading>
            <p className="max-w-3xl text-base leading-relaxed whitespace-pre-line">{p.premise}</p>
            {p.setting && <p className="mt-3 max-w-3xl text-sm leading-relaxed text-zinc-500">Ambientazione: {p.setting}</p>}
          </section>

          <section>
            <SectionHeading title="Scaletta" hint={p.beats.length ? `${p.beats.length} blocchi · cosa succede, in ordine` : undefined}>
              {p.beats.length > 0 && <EditInChat prompt="Cambia la scaletta: " />}
            </SectionHeading>
            {p.beats.length ? (
              <Beats beats={p.beats} />
            ) : (
              <button
                type="button"
                onClick={() => sendToChat("Scrivi la scaletta a blocchi di questa trama.")}
                className="flex w-full max-w-xl flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-zinc-300 px-6 py-10 text-sm text-zinc-500 transition hover:border-accent hover:text-accent dark:border-zinc-700"
              >
                <span className="text-2xl leading-none">+</span>
                Fatti scrivere la scaletta a blocchi
              </button>
            )}
          </section>
        </div>

        <aside className="space-y-8 text-sm">
          <section>
            <SectionHeading title="Valutazione" />
            {r ? (
              <div className="space-y-3">
                <Scores review={r} />
                <p className="text-xs text-zinc-500">Totale {r.total}</p>
                {r.critique && <p className="leading-relaxed text-zinc-600 dark:text-zinc-400">{r.critique}</p>}
              </div>
            ) : (
              <AskChat prompt="Valuta le trame e dimmi la migliore">
                <span className="text-xs">Non ancora valutata: chiedi alla chat di valutarla.</span>
              </AskChat>
            )}
          </section>

          <section>
            <SectionHeading title="Personaggi">
              <EditInChat prompt="Cambia i personaggi di questa trama: " />
            </SectionHeading>
            {p.cast.length ? (
              <ul className="space-y-3">
                {p.cast.map((c) => (
                  <li key={c.name} className={cx(cardClass, "p-3")}>
                    <p className="font-medium">
                      {c.name}
                      {c.role && <span className="font-normal text-zinc-400"> · {c.role}</span>}
                    </p>
                    {c.sketch && <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">{c.sketch}</p>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-zinc-400">Nessun personaggio indicato.</p>
            )}
            <p className="mt-2 text-xs text-zinc-400">Sono una proposta: i personaggi veri si creano nella sezione Personaggi.</p>
          </section>

          <section>
            <SectionHeading title="Colpo di scena">
              <EditInChat prompt="Cambia il colpo di scena: " />
            </SectionHeading>
            {p.twist ? <p className="leading-relaxed">{p.twist}</p> : <AskChat prompt="Aggiungi un colpo di scena a questa trama">Nessun colpo di scena: chiedilo alla chat.</AskChat>}
          </section>
        </aside>
      </div>
    </div>
  );
}

/** Scaletta come diagramma: blocchi numerati uniti da frecce; ogni blocco si modifica dalla chat. */
function Beats({ beats }: { beats: Pitch["beats"] }) {
  return (
    <ol className="max-w-2xl">
      {beats.map((b, i) => (
        <li key={i} className="group">
          <div className={cx(cardClass, "flex gap-4 p-4 transition group-hover:ring-2 group-hover:ring-accent dark:group-hover:ring-accent")}>
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-soft font-display text-base text-accent dark:bg-orange-950">{i + 1}</span>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-baseline gap-2">
                <p className="mr-auto font-semibold">{b.title}</p>
                <button type="button" onClick={() => prefillChat(`Blocco ${i + 1} «${b.title}»: `)} className="shrink-0 text-xs text-zinc-400 opacity-0 transition group-hover:opacity-100 hover:text-accent focus:opacity-100">
                  Modifica
                </button>
              </div>
              <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">{b.text}</p>
            </div>
          </div>
          {i < beats.length - 1 && (
            <div className="flex h-7 justify-center" aria-hidden>
              <svg viewBox="0 0 12 28" className="h-full w-3 text-zinc-300 dark:text-zinc-700">
                <path d="M6 0v22M1.5 18L6 24l4.5-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
          )}
        </li>
      ))}
      <li className="pt-3">
        <button type="button" onClick={() => prefillChat("Aggiungi un blocco alla scaletta: ")} className="w-full rounded-2xl border-2 border-dashed border-zinc-300 py-3 text-sm text-zinc-500 transition hover:border-accent hover:text-accent dark:border-zinc-700">
          + Aggiungi un blocco
        </button>
      </li>
    </ol>
  );
}

/** Sceneggiatura in sola lettura: una card per tavola, una riga per vignetta. */
function Script({ story }: { story: Story }) {
  const names = new Map(story.characters.map((c) => [c.id, c.name]));
  const pages = new Map<number, Panel[]>();
  for (const p of [...story.panels].sort((a, b) => a.page - b.page || a.index - b.index)) pages.set(p.page, [...(pages.get(p.page) ?? []), p]);
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {[...pages].map(([page, panels]) => (
        <div key={page} className={cardClass}>
          <div className="flex items-baseline gap-2 border-b border-zinc-100 px-4 py-2.5 dark:border-zinc-800">
            <p className="font-display text-lg tracking-wide">Tavola {page}</p>
            <span className="text-xs text-zinc-400">{panels.length === 1 ? "1 vignetta" : `${panels.length} vignette`}</span>
          </div>
          <ol className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {panels.map((p) => (
              <PanelRow key={p.id} storyId={story.id} p={p} names={names} />
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}

function PanelRow({ storyId, p, names }: { storyId: string; p: Panel; names: Map<string, string> }) {
  const img = p.versions.find((v) => v.id === p.selectedVersionId) ?? p.versions.at(-1) ?? p.thumb;
  const who = p.characters.map((c) => names.get(c.characterId) ?? "?");
  const lines = p.balloons.filter((b) => b.type !== "sfx").length;
  return (
    <li className="flex gap-3 px-4 py-3 text-sm">
      <div className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-zinc-100 dark:bg-zinc-800">
        {img ? (
          <StoryImage storyId={storyId} file={img.file} max={160} alt="" className="size-full object-cover" />
        ) : (
          <span className="flex size-full items-center justify-center text-xs text-zinc-400">{p.index}</span>
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-xs text-zinc-400">
          <span className="font-medium text-zinc-500">#{p.index}</span>
          {p.shot && ` · ${p.shot}`}
        </p>
        <p className="line-clamp-2 leading-snug" title={p.description}>
          {p.description}
        </p>
        {(who.length > 0 || lines > 0) && (
          <p className="truncate text-xs text-zinc-500">
            {who.join(", ")}
            {who.length > 0 && lines > 0 && " · "}
            {lines > 0 && (lines === 1 ? "1 battuta" : `${lines} battute`)}
          </p>
        )}
      </div>
    </li>
  );
}
