import { ModelContext, ThemeProvider, useCallTool, useHostContext, useSendFollowUp, useToolContext } from "mcp-use/react";
import { useState } from "react";
import { Button, ErrorBox, Loading, Shell, useStory, type ViewStory } from "../../src/ui/common.js";
import "../../src/ui/comic.css";

type Pitch = ViewStory["pitches"][number];

function ScoreBar({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center gap-2 text-[11px]">
      <span className="w-20 shrink-0 text-stone-500 dark:text-stone-400">{label}</span>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800">
        <div className="h-full rounded-full bg-stone-900 dark:bg-yellow-300" style={{ width: `${value * 10}%` }} />
      </div>
      <span className="w-5 text-right font-bold tabular-nums">{value}</span>
    </div>
  );
}

function PitchCard(props: {
  pitch: Pitch;
  chosen: boolean;
  marked: boolean;
  onMark: () => void;
  onChoose: () => void;
  busy: boolean;
}) {
  const { pitch: p } = props;
  const [open, setOpen] = useState(false);
  const r = p.review;
  return (
    <article
      className={`flex flex-col gap-2 rounded-xl border-2 bg-white p-3 shadow-[4px_4px_0_0_#1c1917] dark:bg-stone-900 dark:shadow-[4px_4px_0_0_#facc15] ${
        props.chosen ? "border-yellow-400 ring-4 ring-yellow-300" : "border-stone-900 dark:border-stone-500"
      }`}
    >
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          {r && (
            <span className="comic-title mr-1.5 inline-block rounded bg-stone-900 px-1.5 text-sm text-yellow-300">#{r.rank}</span>
          )}
          <h2 className="comic-title m-0 inline text-xl leading-tight">{p.title}</h2>
          <div className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
            {[p.genre, p.tone, p.styleSuggestion].filter(Boolean).join(" · ")}
          </div>
        </div>
        <label className="flex shrink-0 cursor-pointer items-center gap-1 text-[11px] text-stone-500" title="Seleziona per unire più soggetti">
          <input type="checkbox" checked={props.marked} onChange={props.onMark} /> unisci
        </label>
      </header>
      <p className="m-0 text-sm font-bold leading-snug">{p.logline}</p>
      <p className={`m-0 text-[13px] leading-snug text-stone-700 dark:text-stone-300 ${open ? "" : "line-clamp-4"}`}>{p.premise}</p>
      {open && (
        <div className="flex flex-col gap-1.5 text-[13px]">
          <div>
            <b>Ambientazione:</b> {p.setting}
          </div>
          {p.cast.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {p.cast.map((c) => (
                <span key={c.name} className="rounded-full border border-stone-400 px-2 py-0.5 text-[11px]" title={c.sketch}>
                  {c.name} <span className="text-stone-500">· {c.role}</span>
                </span>
              ))}
            </div>
          )}
          {p.twist && (
            <details className="rounded bg-stone-100 p-1.5 dark:bg-stone-800">
              <summary className="cursor-pointer text-[12px] font-bold">Colpo di scena (spoiler)</summary>
              {p.twist}
            </details>
          )}
          {r && <div className="rounded border-l-4 border-yellow-400 bg-yellow-50 p-2 text-[12px] italic dark:bg-yellow-950/40">{r.critique}</div>}
        </div>
      )}
      {r && (
        <div className="flex flex-col gap-1">
          <ScoreBar label="Originalità" value={r.scores.originality} />
          <ScoreBar label="Coerenza" value={r.scores.coherence} />
          <ScoreBar label="Resa visiva" value={r.scores.visual} />
          <ScoreBar label="Emozione" value={r.scores.emotion} />
        </div>
      )}
      <div className="mt-auto flex items-center justify-between gap-2 pt-1">
        <button type="button" className="text-[12px] font-bold underline" onClick={() => setOpen((o) => !o)}>
          {open ? "Meno dettagli" : "Dettagli e critica"}
        </button>
        <Button variant="primary" small disabled={props.busy || props.chosen} onClick={props.onChoose}>
          {props.chosen ? "Scelto ✓" : "Scegli questo"}
        </Button>
      </div>
    </article>
  );
}

export default function PitchBoard() {
  const ctx = useToolContext<"show_pitches">();
  const storyId = ctx.status === "ready" ? ctx.toolOutput.storyId : ctx.toolInput?.storyId;
  const { story, error, refresh } = useStory(storyId);
  const select = useCallTool("pitch_select");
  const followUp = useSendFollowUp();
  const { hostCapabilities } = useHostContext();
  const [marked, setMarked] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [sent, setSent] = useState<string | undefined>();
  const canFollowUp = hostCapabilities?.message !== undefined;

  if (ctx.status === "error") return <ErrorBox message={ctx.error.message} />;

  const pitches = story ? [...story.pitches].sort((a, b) => (a.review?.rank ?? 99) - (b.review?.rank ?? 99)) : [];

  async function choose(p: Pitch) {
    if (!storyId) return;
    await select.callTool({ storyId, pitchId: p.id, notes: notes || undefined });
    await refresh();
    const msg = `Ho scelto il soggetto «${p.title}» (${p.id}).${notes ? ` Note: ${notes}` : ""} Procedi con la sceneggiatura.`;
    setSent(msg);
    if (canFollowUp) await followUp({ prompt: msg }).catch(() => undefined);
  }

  async function merge() {
    const chosen = pitches.filter((p) => marked.includes(p.id));
    const msg = `Unisci questi soggetti in uno nuovo: ${chosen.map((p) => `«${p.title}» (${p.id})`).join(" + ")}.${notes ? ` Indicazioni: ${notes}` : ""}`;
    setSent(msg);
    if (canFollowUp) await followUp({ prompt: msg }).catch(() => undefined);
  }

  async function regenerate() {
    const msg = `Nessuno di questi soggetti mi convince: scrivine altri.${notes ? ` Indicazioni: ${notes}` : ""}`;
    setSent(msg);
    if (canFollowUp) await followUp({ prompt: msg }).catch(() => undefined);
  }

  return (
    <ThemeProvider>
      <Shell kicker="Riunione di redazione · soggetti" title={story?.title ?? "Soggetti"}>
        {story && (
          <ModelContext
            content={`L'utente sta guardando ${pitches.length} soggetti${story.selectedPitchId ? `; scelto: ${story.selectedPitchId}` : ""}${marked.length ? `; selezionati per unione: ${marked.join(", ")}` : ""}.`}
          />
        )}
        {error && <ErrorBox message={error} />}
        {!story ? (
          <Loading label="Carico i soggetti…" />
        ) : pitches.length === 0 ? (
          <p className="text-sm">Nessun soggetto ancora: i soggettisti sono al lavoro.</p>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {pitches.map((p) => (
                <PitchCard
                  key={p.id}
                  pitch={p}
                  chosen={story.selectedPitchId === p.id}
                  marked={marked.includes(p.id)}
                  busy={select.isPending}
                  onMark={() => setMarked((m) => (m.includes(p.id) ? m.filter((x) => x !== p.id) : [...m, p.id]))}
                  onChoose={() => void choose(p)}
                />
              ))}
            </div>
            <div className="mt-4 flex flex-col gap-2 rounded-xl border-2 border-dashed border-stone-400 p-3">
              <textarea
                className="min-h-[54px] w-full resize-y rounded-lg border border-stone-400 bg-white p-2 text-sm dark:bg-stone-900"
                placeholder="Note per il regista (facoltative): cosa cambiare, cosa tenere, toni, finale…"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
              <div className="flex flex-wrap gap-2">
                <Button disabled={marked.length < 2 || !canFollowUp} onClick={() => void merge()}>
                  Unisci i selezionati ({marked.length})
                </Button>
                <Button disabled={!canFollowUp} onClick={() => void regenerate()}>
                  Altri soggetti
                </Button>
              </div>
              {sent && <div className="text-[12px] text-stone-600 dark:text-stone-400">Inviato al regista: “{sent}”</div>}
              {!canFollowUp && (
                <div className="text-[12px] text-stone-500">Questo client non permette messaggi dal widget: scrivi la scelta in chat.</div>
              )}
            </div>
          </>
        )}
      </Shell>
    </ThemeProvider>
  );
}
