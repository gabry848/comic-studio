import { useState } from "react";
import { Link, useParams } from "react-router";
import { coverOf, storyImage, type Story, type StoryView } from "../api";
import { ChatPanel } from "../components/ChatPanel";
import { OutdatedPanel } from "../components/Outdated";
import { Lightbox } from "../components/Lightbox";
import { finalImage, PageSheet, PanelSketch, storyPages } from "../components/PageSheet";
import { SectionLayout } from "../components/Shell";
import { StoryImage } from "../components/StoryImage";
import { PresetArt } from "../components/StylePresets";
import { busy, cardClass, Icon, ICON, SectionHeading, SectionLoading, useStory } from "../components/section";
import { cx } from "../components/ui";
import { prefillChat } from "../events";

/**
 * Panoramica della storia: copertina, titolo e trama in alto, i numeri, a che
 * punto è ogni fase, cosa manca per finire, cast, ambienti e un colpo d'occhio
 * sulle tavole. È la prima pagina di una storia; la chat è quella del regista.
 */

const TITLE = "Panoramica";

type Character = Story["characters"][number];
type StepState = "done" | "doing" | "todo";

const PHASE: Record<Story["phase"], string> = {
  pitching: "soggetti",
  scripting: "sceneggiatura",
  design: "design",
  storyboard: "storyboard",
  production: "produzione",
  lettering: "lettering",
  done: "finita",
};

const ROLE_LABEL: Record<Character["role"], string> = { protagonist: "protagonista", main: "principale", secondary: "secondario", extra: "comparsa" };

const usd = (n: number) => `$${n.toFixed(2)}`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const names = (list: { name: string }[]) => (list.length > 3 ? `${list.slice(0, 3).map((x) => x.name).join(", ")} e altri ${list.length - 3}` : list.map((x) => x.name).join(", "));
const working = (v: StoryView) =>
  v.jobs.queued + v.jobs.running > 0 || v.story.panels.some((p) => busy(p.status)) || v.story.characters.some((c) => busy(c.sheet.status)) || busy(v.story.cover.status);

interface Step {
  label: string;
  detail: string;
  state: StepState;
  to: string;
}

interface Missing {
  text: string;
  to: string;
  ask: string;
  /** false = consiglio: si può finire anche senza */
  needed: boolean;
}

/** Fasi del lavoro, nell'ordine in cui si fanno, con lo stato calcolato dalla storia. */
function stepsOf(s: Story, exports: number): Step[] {
  const selected = s.pitches.find((p) => p.id === s.selectedPitchId);
  const cast = s.characters.filter((c) => c.role !== "extra");
  const drawnCast = cast.filter((c) => c.sheet.candidates.length > 0);
  const drawnPlaces = s.locations.filter((l) => l.image.candidates.length > 0);
  const n = s.panels.length;
  const approved = s.panels.filter((p) => p.status === "approved").length;
  const drawn = s.panels.filter((p) => p.versions.length > 0).length;
  const thumbs = s.panels.filter((p) => p.thumb).length;
  const part = (done: number, of: number): StepState => (of > 0 && done === of ? "done" : done > 0 ? "doing" : "todo");
  return [
    { label: "Trama", to: "plot", state: selected ? "done" : s.pitches.length ? "doing" : "todo", detail: selected ? selected.title : s.pitches.length ? `${plural(s.pitches.length, "trama", "trame")} da scegliere` : "nessuna trama" },
    { label: "Stile grafico", to: "style", state: s.style ? "done" : "todo", detail: s.style?.name ?? "da scegliere" },
    { label: "Personaggi", to: "characters", state: part(drawnCast.length, cast.length), detail: cast.length ? `${drawnCast.length}/${cast.length} disegnati` : "nessuno" },
    { label: "Ambienti", to: "locations", state: part(drawnPlaces.length, s.locations.length), detail: s.locations.length ? `${drawnPlaces.length}/${s.locations.length} disegnati` : "nessuno" },
    { label: "Sceneggiatura", to: "plot", state: n ? "done" : "todo", detail: n ? `${plural(new Set(s.panels.map((p) => p.page)).size, "tavola", "tavole")} · ${n} vignette` : "da scrivere" },
    { label: "Bozze", to: "storyboard", state: part(thumbs, n), detail: n ? `${thumbs}/${n} · facoltative` : "facoltative" },
    { label: "Produzione", to: "production", state: n && approved === n ? "done" : drawn ? "doing" : "todo", detail: n ? `${approved}/${n} approvate` : "—" },
    { label: "Copertina ed export", to: "reader", state: exports ? "done" : s.cover.candidates.length ? "doing" : "todo", detail: exports ? plural(exports, "file esportato", "file esportati") : s.cover.candidates.length ? "copertina pronta" : "da fare" },
  ];
}

/** Cosa manca per finire, dal primo passo che blocca ai ritocchi facoltativi. */
function missingOf(s: Story, exports: number): Missing[] {
  const out: Missing[] = [];
  const selected = s.pitches.find((p) => p.id === s.selectedPitchId);
  const cast = s.characters.filter((c) => c.role !== "extra");
  const undrawn = cast.filter((c) => !c.sheet.candidates.length && !busy(c.sheet.status));
  const unapproved = cast.filter((c) => c.sheet.candidates.length && !c.sheet.approvedId);
  const places = s.locations.filter((l) => !l.image.candidates.length && !busy(l.image.status));
  const count = (st: Story["panels"][number]["status"]) => s.panels.filter((p) => p.status === st).length;
  const n = s.panels.length;

  if (!selected) out.push(s.pitches.length ? { text: "Scegli una delle trame proposte", to: "plot", ask: "Quale trama mi consigli tra quelle proposte?", needed: true } : { text: "Fatti proporre qualche trama", to: "plot", ask: "Proponimi 3 trame per questa storia", needed: true });
  if (!s.style) out.push({ text: "Scegli lo stile grafico: ogni immagine lo segue", to: "style", ask: "Consigliami lo stile grafico più adatto a questa storia", needed: true });
  if (selected && !s.synopsis) out.push({ text: "Manca la sinossi", to: "plot", ask: "Scrivi la sinossi della storia", needed: false });
  if (!cast.length) out.push({ text: "Nessun personaggio nel cast", to: "characters", ask: "Crea i personaggi principali della storia", needed: true });
  if (undrawn.length) out.push({ text: `Da disegnare: ${names(undrawn)}`, to: "characters", ask: `Disegna ${names(undrawn)}`, needed: true });
  if (unapproved.length) out.push({ text: `Model sheet da approvare: ${names(unapproved)}`, to: "characters", ask: `Approva le model sheet di ${names(unapproved)}`, needed: false });
  if (places.length) out.push({ text: `Ambienti senza immagine: ${names(places)}`, to: "locations", ask: `Disegna gli ambienti ${names(places)}`, needed: false });
  if (!s.narrativeStyle) out.push({ text: "Stile narrativo non definito (voce, tono, dialoghi)", to: "narrative", ask: "Definisci lo stile narrativo adatto a questa storia", needed: false });
  if (selected && !n) out.push({ text: "Manca la sceneggiatura", to: "plot", ask: "Scrivi la sceneggiatura", needed: true });
  if (count("draft")) out.push({ text: `${plural(count("draft"), "vignetta", "vignette")} ancora da disegnare`, to: "production", ask: "Avvia la produzione delle vignette mancanti", needed: true });
  if (count("failed")) out.push({ text: `${plural(count("failed"), "vignetta", "vignette")} con errore`, to: "production", ask: "Rifai le vignette con errore", needed: true });
  if (count("review")) out.push({ text: `${plural(count("review"), "vignetta", "vignette")} da approvare`, to: "production", ask: "Controlla e approva le vignette da approvare", needed: true });
  if (!s.cover.candidates.length) out.push({ text: "Manca la copertina", to: "reader", ask: "Disegna la copertina della storia con i protagonisti", needed: false });
  if (n && count("approved") === n && !exports) out.push({ text: "Tutto approvato: esporta il PDF", to: "reader", ask: "Esporta la storia in PDF", needed: true });
  return out.sort((a, b) => Number(b.needed) - Number(a.needed));
}

export function OverviewPage() {
  const { pid, sid } = useParams() as { pid: string; sid: string };
  const story = useStory(sid, working);
  const [zoom, setZoom] = useState<{ src: string; label: string }>();
  const v = story.data;
  if (!v) return <SectionLoading title={TITLE} error={story.error} />;
  const s = v.story;
  const base = `/p/${pid}/s/${sid}`;
  const exports = v.exports?.length ?? 0;
  const selected = s.pitches.find((p) => p.id === s.selectedPitchId);
  const cover = coverOf(s.cover);
  const steps = stepsOf(s, exports);
  const missing = missingOf(s, exports);
  // i suggerimenti della chat: le prime cose che mancano, già scritte come richieste
  const suggestions = ["A che punto è la storia?", ...(missing.length ? missing.slice(0, 3).map((m) => m.ask) : ["Rileggi la storia e dimmi cosa migliorare"])];
  const chat = <ChatPanel ctx={{ projectId: pid, storyId: sid, section: "general" }} variant="float" suggestions={suggestions} />;
  const n = s.panels.length;
  const approved = s.panels.filter((p) => p.status === "approved").length;
  const pages = storyPages(s);
  const doneSteps = steps.filter((x) => x.state === "done").length;

  return (
    <SectionLayout title={TITLE} chat={chat}>
      {/* copertina e identità della storia */}
      <div className="mb-10 grid gap-8 md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
        <button
          type="button"
          disabled={!cover}
          onClick={() => cover && setZoom({ src: storyImage(sid, cover.file, 2048), label: `${s.title} · copertina` })}
          className="relative aspect-[2/3] overflow-hidden rounded-2xl bg-ink shadow-lg ring-1 ring-zinc-200 transition enabled:hover:ring-2 enabled:hover:ring-accent dark:ring-zinc-800"
        >
          {cover ? (
            <StoryImage storyId={sid} file={cover.file} max={900} alt={`Copertina di ${s.title}`} className="size-full object-contain" />
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-3 bg-accent-soft bg-[radial-gradient(color-mix(in_oklch,var(--color-accent)_35%,transparent)_1.2px,transparent_1.7px)] bg-[size:10px_10px] px-6 text-center dark:bg-orange-950">
              <span className="font-display text-7xl text-accent drop-shadow-[3px_3px_0_var(--color-ink)]">{s.title.trim().charAt(0).toUpperCase() || "?"}</span>
              <span className="text-xs text-zinc-500">Ancora senza copertina</span>
            </div>
          )}
          {busy(s.cover.status) && <span className="absolute right-2 bottom-2 animate-pulse rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-white">copertina in disegno…</span>}
        </button>

        <div className="min-w-0 space-y-5">
          <div className="space-y-2">
            <p className="text-xs tracking-wide text-zinc-400 uppercase">
              Fase · {PHASE[s.phase] ?? s.phase}
              {selected?.genre ? ` · ${selected.genre}` : ""}
            </p>
            <h2 className="font-display text-5xl leading-none tracking-wide">{s.title}</h2>
            {selected ? (
              <p className="max-w-3xl text-lg leading-relaxed text-zinc-600 italic dark:text-zinc-300">{selected.logline}</p>
            ) : (
              <button type="button" onClick={() => prefillChat("Proponimi 3 trame per questa storia")} className="text-left text-zinc-400 hover:text-accent">
                Ancora nessuna trama scelta: fatti proporre qualche idea dalla chat.
              </button>
            )}
          </div>

          {s.synopsis && (
            <div className="max-w-3xl">
              <p className="line-clamp-5 text-sm leading-relaxed whitespace-pre-line text-zinc-600 dark:text-zinc-400">{s.synopsis}</p>
              <Link to={`${base}/plot`} className="mt-1 inline-block text-xs text-accent hover:underline">
                Leggi la trama completa →
              </Link>
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            {s.style && (
              <Link to={`${base}/style`} className={cx(cardClass, "flex items-center gap-3 p-2 pr-4 transition hover:ring-2 hover:ring-accent dark:hover:ring-accent")}>
                <span className="size-10 overflow-hidden rounded-lg">
                  <PresetArt id={s.style.preset} />
                </span>
                <span className="text-sm">
                  <span className="block text-[11px] text-zinc-400">Stile grafico</span>
                  {s.style.name}
                </span>
              </Link>
            )}
            {s.narrativeStyle && (
              <Link to={`${base}/narrative`} className={cx(cardClass, "flex max-w-xs items-center p-2 px-4 transition hover:ring-2 hover:ring-accent dark:hover:ring-accent")}>
                <span className="text-sm">
                  <span className="block text-[11px] text-zinc-400">Stile narrativo</span>
                  <span className="line-clamp-1">{s.narrativeStyle.voice || s.narrativeStyle.tone || "definito"}</span>
                </span>
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* i numeri */}
      <div className="mb-10 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Tavole" value={new Set(s.panels.map((p) => p.page)).size} />
        <Stat label="Vignette" value={n} />
        <Stat label="Approvate" value={n ? `${approved}/${n}` : "—"} hint={n ? `${Math.round((approved / n) * 100)}%` : undefined} bar={n ? approved / n : undefined} />
        <Stat label="Personaggi" value={s.characters.filter((c) => c.role !== "extra").length} hint={s.characters.some((c) => c.role === "extra") ? `+ ${s.characters.filter((c) => c.role === "extra").length} comparse` : undefined} />
        <Stat label="Ambienti" value={s.locations.length} />
        <Stat label="Speso" value={usd(v.spentUsd)} hint={`vignette ${usd(v.productionSpentUsd)}`} />
      </div>

      <OutdatedPanel storyId={sid} className="mb-10" />

      {/* a che punto siamo */}
      <section className="mb-10">
        <SectionHeading title="A che punto siamo" hint={`${doneSteps} fasi su ${steps.length} completate`} />
        <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
          {steps.map((st, i) => (
            <li key={st.label}>
              <Link
                to={`${base}/${st.to}`}
                className={cx(
                  cardClass,
                  "flex h-full flex-col gap-2 p-3 transition hover:ring-2 hover:ring-accent dark:hover:ring-accent",
                  st.state === "doing" && "ring-accent/60 dark:ring-accent/60",
                )}
              >
                <span
                  className={cx(
                    "flex size-7 items-center justify-center rounded-full text-xs font-semibold",
                    st.state === "done" && "bg-emerald-500 text-white",
                    st.state === "doing" && "bg-accent text-white",
                    st.state === "todo" && "bg-zinc-100 text-zinc-400 dark:bg-zinc-800",
                  )}
                >
                  {st.state === "done" ? <Icon d={ICON.check} /> : i + 1}
                </span>
                <span className="text-sm font-medium leading-tight">{st.label}</span>
                <span className="line-clamp-2 text-xs text-zinc-500">{st.detail}</span>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      {/* cosa manca */}
      <section className="mb-10">
        <SectionHeading title="Cosa manca" hint={missing.length ? "dal più importante · «Chiedi» lo prepara nella chat" : undefined} />
        {missing.length ? (
          <ul className={cx(cardClass, "divide-y divide-zinc-100 dark:divide-zinc-800")}>
            {missing.map((m) => (
              <li key={m.text} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <span className={cx("size-2 shrink-0 rounded-full", m.needed ? "bg-accent" : "bg-zinc-300 dark:bg-zinc-600")} title={m.needed ? "Serve per finire" : "Consigliato"} />
                <span className="mr-auto min-w-0">{m.text}</span>
                <button type="button" onClick={() => prefillChat(m.ask)} className="rounded-md px-2 py-1 text-xs text-accent hover:bg-accent-soft dark:hover:bg-orange-950">
                  Chiedi
                </button>
                <Link to={`${base}/${m.to}`} className="rounded-md px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-100 hover:text-ink dark:hover:bg-zinc-800">
                  Vai →
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className={cx(cardClass, "flex items-center gap-3 p-4 text-sm")}>
            <span className="flex size-7 items-center justify-center rounded-full bg-emerald-500 text-white">
              <Icon d={ICON.check} />
            </span>
            Tutto pronto: la storia è completa ed esportata.
          </div>
        )}
      </section>

      {/* cast e ambienti */}
      <div className="mb-10 grid gap-10 lg:grid-cols-2">
        <section>
          <SectionHeading title="Cast" hint={s.characters.length ? plural(s.characters.length, "personaggio", "personaggi") : undefined}>
            <Link to={`${base}/characters`} className="text-xs text-zinc-400 hover:text-accent">
              Tutti →
            </Link>
          </SectionHeading>
          {s.characters.length ? (
            <div className="-m-1 flex gap-3 overflow-x-auto p-1">
              {s.characters.map((c) => {
                const img = coverOf(c.sheet) ?? c.uploads.at(-1);
                return (
                  <Link key={c.id} to={`${base}/characters/${c.id}`} className="group w-24 shrink-0">
                    <div className="aspect-[4/5] overflow-hidden rounded-xl bg-zinc-100 ring-1 ring-zinc-200 transition group-hover:ring-2 group-hover:ring-accent dark:bg-zinc-800 dark:ring-zinc-800">
                      {img ? (
                        <StoryImage storyId={sid} file={img.file} max={300} variant={img.engine === "upload" ? undefined : "figure"} alt={c.name} className="size-full object-cover" />
                      ) : (
                        <div className="flex size-full items-center justify-center font-display text-4xl text-zinc-300 dark:text-zinc-600">{c.name.charAt(0)}</div>
                      )}
                    </div>
                    <p className="mt-1 truncate text-xs font-medium">{c.name}</p>
                    <p className="text-[11px] text-zinc-400">{ROLE_LABEL[c.role]}</p>
                  </Link>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-zinc-400">Nessun personaggio ancora.</p>
          )}
        </section>

        <section>
          <SectionHeading title="Ambienti" hint={s.locations.length ? plural(s.locations.length, "luogo", "luoghi") : undefined}>
            <Link to={`${base}/locations`} className="text-xs text-zinc-400 hover:text-accent">
              Tutti →
            </Link>
          </SectionHeading>
          {s.locations.length ? (
            <div className="-m-1 flex gap-3 overflow-x-auto p-1">
              {s.locations.map((l) => {
                const img = coverOf(l.image) ?? l.uploads.at(-1);
                return (
                  <Link key={l.id} to={`${base}/locations/${l.id}`} className="group w-36 shrink-0">
                    <div className="aspect-[3/2] overflow-hidden rounded-xl bg-zinc-100 ring-1 ring-zinc-200 transition group-hover:ring-2 group-hover:ring-accent dark:bg-zinc-800 dark:ring-zinc-800">
                      {img ? <StoryImage storyId={sid} file={img.file} max={400} alt={l.name} className="size-full object-cover" /> : <div className="size-full" />}
                    </div>
                    <p className="mt-1 truncate text-xs font-medium">{l.name}</p>
                  </Link>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-zinc-400">Nessun ambiente ancora.</p>
          )}
        </section>
      </div>

      {/* colpo d'occhio sulle tavole */}
      {pages.length > 0 && (
        <section>
          <SectionHeading title="Tavole" hint={pages.length > 12 ? `le prime 12 di ${pages.length}` : plural(pages.length, "tavola", "tavole")}>
            <Link to={`${base}/reader`} className="text-xs text-zinc-400 hover:text-accent">
              Leggi tutto →
            </Link>
          </SectionHeading>
          <div className="grid grid-cols-3 gap-4 sm:grid-cols-4 lg:grid-cols-6">
            {pages.slice(0, 12).map((pg) => {
              const sheet = pg.page?.useSheet ? pg.page.sheet : undefined;
              return (
                <Link key={pg.number} to={`${base}/production`} className="group block">
                  <PageSheet
                    format={s.pageFormat}
                    page={pg.page}
                    panels={pg.panels}
                    className="transition group-hover:ring-2 group-hover:ring-accent"
                    cover={sheet && <StoryImage storyId={sid} file={sheet.file} max={400} alt="" className="size-full object-cover" />}
                    renderPanel={(p) => {
                      const img = finalImage(p) ?? p.thumb;
                      return img ? (
                        <StoryImage storyId={sid} file={img.file} max={240} alt="" className={cx("size-full object-cover", !finalImage(p) && "opacity-50 grayscale")} />
                      ) : (
                        <PanelSketch p={p} className="size-full text-[6px]" />
                      );
                    }}
                  />
                  <p className="mt-1 text-center text-[11px] text-zinc-400">Tavola {pg.number}</p>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {zoom && <Lightbox {...zoom} onClose={() => setZoom(undefined)} />}
    </SectionLayout>
  );
}

function Stat({ label, value, hint, bar }: { label: string; value: string | number; hint?: string; bar?: number }) {
  return (
    <div className={cx(cardClass, "space-y-1 p-4")}>
      <p className="text-xs text-zinc-400">{label}</p>
      <p className="text-2xl font-semibold tracking-tight">{value}</p>
      {bar !== undefined && (
        <div className="h-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${bar * 100}%` }} />
        </div>
      )}
      {hint && <p className="text-xs text-zinc-500">{hint}</p>}
    </div>
  );
}
