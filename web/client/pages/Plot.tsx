import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useParams } from "react-router";
import { api, coverOf, storyImage, type Story } from "../api";
import { ChatPanel } from "../components/ChatPanel";
import { Lightbox } from "../components/Lightbox";
import { SectionLayout } from "../components/Shell";
import { StoryImage } from "../components/StoryImage";
import { AskChat, cardClass, ChatAddCard, ChatChips, Icon, ICON, SectionHeading, SectionLoading, SmallButton, useStory } from "../components/section";
import { Badge, cx, ErrorNote } from "../components/ui";

/**
 * Sezione Trama: titolo, soggetto scelto e sinossi in alto; sotto i soggetti
 * proposti (con i voti della revisione) e la sceneggiatura in sola lettura,
 * tavola per tavola. Si scrive tutto parlando con la chat; qui restano i gesti
 * piccoli (scegliere un soggetto, scegliere la copertina).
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
  const { pid, sid } = useParams() as { pid: string; sid: string };
  const qc = useQueryClient();
  const story = useStory(sid);
  const refresh = () => qc.invalidateQueries({ queryKey: ["story", sid] });
  const run = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn(), onSuccess: refresh });
  const [zoom, setZoom] = useState<{ src: string; label: string }>();

  const s = story.data?.story;
  if (!s) return <SectionLoading title={TITLE} error={story.error} />;

  const chat = <ChatPanel ctx={{ projectId: pid, storyId: sid, section: "plot" }} variant="float" />;
  const selected = s.pitches.find((p) => p.id === s.selectedPitchId);
  // con la revisione fatta, in ordine di classifica; il soggetto scelto sempre per primo
  const pitches = [...s.pitches].sort((a, b) => Number(b.id === s.selectedPitchId) - Number(a.id === s.selectedPitchId) || (a.review?.rank ?? 99) - (b.review?.rank ?? 99));
  const cover = coverOf(s.cover);
  const covers = [...s.cover.candidates].reverse();

  const choose = (p: Pitch) => {
    const msg = selected
      ? `Cambiare soggetto e passare a «${p.title}»?${s.panels.length ? " La sceneggiatura attuale resta, ma potrebbe non corrispondere più alla trama." : ""}`
      : `Scegliere «${p.title}» come soggetto della storia?`;
    if (confirm(msg)) run.mutate(() => api("POST", `/stories/${sid}/pitches/select`, { pitchId: p.id }));
  };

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
              <StoryImage storyId={sid} file={cover.file} max={900} alt={`Copertina di ${s.title}`} className="aspect-[2/3] w-full object-cover" />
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
                    <StoryImage storyId={sid} file={v.file} max={200} alt="" className="aspect-[2/3] w-full object-cover" />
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
              <AskChat prompt={selected ? "Scrivi la sinossi della storia" : "Proponimi 3 soggetti"}>
                {selected ? "Ancora nessuna sinossi: chiedila alla chat." : "Ancora nessuna trama: fatti proporre qualche soggetto dalla chat."}
              </AskChat>
            )}
          </div>
          <ChatChips
            items={
              selected
                ? ["Rendi il finale più forte", s.panels.length ? "Riscrivi la sceneggiatura: " : "Scrivi la sceneggiatura", "Cambia il titolo: ", "Aggiungi un colpo di scena"]
                : ["Proponimi 3 soggetti", "Voglio una storia su ", "Valuta i soggetti e dimmi il migliore"]
            }
          />
        </aside>
      </div>

      <section className="mb-12">
        <SectionHeading title="Soggetti" hint={selected ? "quello scelto guida la sceneggiatura" : "scegline uno per passare alla sceneggiatura"} />
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {pitches.map((p) => (
            <PitchCard key={p.id} p={p} chosen={p.id === s.selectedPitchId} disabled={run.isPending} onChoose={() => choose(p)} />
          ))}
          <ChatAddCard label={pitches.length ? "Altri soggetti" : "Proponimi 3 soggetti"} prompt={pitches.length ? "Proponimi altri 3 soggetti" : "Proponimi 3 soggetti"} className="min-h-48" />
        </div>
      </section>

      <section>
        <SectionHeading title="Sceneggiatura" hint={s.panels.length ? `${new Set(s.panels.map((x) => x.page)).size} tavole · ${s.panels.length} vignette · solo lettura` : undefined} />
        {s.panels.length ? (
          <Script story={s} />
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-zinc-400">{selected ? "Ancora nessuna sceneggiatura: la scrive la chat, tavola per tavola." : "La sceneggiatura arriva dopo la scelta del soggetto."}</p>
            {selected && <ChatChips items={["Scrivi la sceneggiatura", "Scrivi la sceneggiatura in "]} />}
          </div>
        )}
      </section>

      {zoom && <Lightbox {...zoom} onClose={() => setZoom(undefined)} />}
    </SectionLayout>
  );
}

function PitchCard({ p, chosen, disabled, onChoose }: { p: Pitch; chosen: boolean; disabled: boolean; onChoose: () => void }) {
  const r = p.review;
  return (
    <div className={cx(cardClass, "flex flex-col", chosen && "ring-2 ring-accent dark:ring-accent")}>
      <div className="space-y-3 p-5">
        <div className="flex items-start gap-2">
          <p className="mr-auto text-base font-semibold leading-snug">{p.title}</p>
          {chosen && (
            <span className="flex shrink-0 items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-white">
              <Icon d={ICON.check} /> scelto
            </span>
          )}
          {r && <Badge tone={r.rank === 1 ? "accent" : "neutral"}>#{r.rank}</Badge>}
        </div>
        <p className="text-sm leading-relaxed italic">{p.logline}</p>
        {(p.genre || p.tone) && <p className="text-xs tracking-wide text-zinc-400 uppercase">{[p.genre, p.tone].filter(Boolean).join(" · ")}</p>}
        {p.premise && <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">{p.premise}</p>}
        {p.setting && <p className="text-xs leading-relaxed text-zinc-500">Ambientazione: {p.setting}</p>}

        {p.cast.length > 0 && (
          <div className="space-y-1">
            <p className="text-xs tracking-wide text-zinc-400 uppercase">Personaggi</p>
            <ul className="space-y-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              {p.cast.map((c) => (
                <li key={c.name}>
                  <span className="font-medium text-ink dark:text-zinc-100">{c.name}</span>
                  {c.role && <span className="text-zinc-400"> · {c.role}</span>}
                  {c.sketch && <> — {c.sketch}</>}
                </li>
              ))}
            </ul>
          </div>
        )}

        {p.twist && (
          <details>
            <summary className="cursor-pointer text-xs text-zinc-500 hover:text-ink dark:hover:text-zinc-200">Colpo di scena</summary>
            <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">{p.twist}</p>
          </details>
        )}
      </div>

      <div className="mt-auto space-y-3 border-t border-zinc-100 p-5 dark:border-zinc-800">
        {r ? (
          <>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
              {(Object.keys(SCORE_LABEL) as (keyof typeof SCORE_LABEL)[]).map((k) => (
                <div key={k}>
                  <div className="flex justify-between text-[11px] text-zinc-500">
                    <span>{SCORE_LABEL[k]}</span>
                    <span>{r.scores[k]}</span>
                  </div>
                  <div className="h-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${r.scores[k] * 10}%` }} />
                  </div>
                </div>
              ))}
            </div>
            {r.critique && (
              <details>
                <summary className="cursor-pointer text-xs text-zinc-500 hover:text-ink dark:hover:text-zinc-200">Giudizio · totale {r.total}</summary>
                <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">{r.critique}</p>
              </details>
            )}
          </>
        ) : (
          <AskChat prompt="Valuta i soggetti e dimmi il migliore">
            <span className="text-xs">Non ancora valutato: chiedi alla chat di valutarlo.</span>
          </AskChat>
        )}
        {!chosen && (
          <div className="flex justify-end">
            <SmallButton disabled={disabled} onClick={onChoose}>
              Scegli questo
            </SmallButton>
          </div>
        )}
      </div>
    </div>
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
