import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useParams } from "react-router";
import { api, coverOf, get, storyImage, type StoryView } from "../api";
import { ChatPanel } from "../components/ChatPanel";
import { Lightbox } from "../components/Lightbox";
import { SectionLayout } from "../components/Shell";
import { StoryImage } from "../components/StoryImage";
import { PresetArt, PresetPicker, useStylePresets } from "../components/StylePresets";
import { cx, ErrorNote } from "../components/ui";
import { prefillChat } from "../events";

const busy = (status: string) => status === "queued" || status === "generating";

/**
 * Sezione Stile grafico: lo stile in uso con le sue prove, e i preset da cui
 * partire. Va scelto prima dei personaggi; si rifinisce parlando con la chat.
 */
export function StylePage() {
  const { pid, sid } = useParams() as { pid: string; sid: string };
  const qc = useQueryClient();
  const story = useQuery({
    queryKey: ["story", sid],
    queryFn: () => get<StoryView>(`/stories/${sid}`),
    refetchInterval: (q) => (q.state.data && busy(q.state.data.story.styleSamples.status) ? 5000 : false),
  });
  const presets = useStylePresets();
  const [changed, setChanged] = useState(false);
  const [zoom, setZoom] = useState<{ src: string; label: string }>();
  const sample = useMutation({
    mutationFn: () => api("POST", `/stories/${sid}/style/samples`, {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["story", sid] }),
  });
  const chat = <ChatPanel ctx={{ projectId: pid, storyId: sid, section: "style" }} variant="float" />;

  const s = story.data?.story;
  if (!s)
    return (
      <SectionLayout title="Stile grafico" chat={null}>
        {story.error ? <ErrorNote error={story.error} /> : <p className="text-sm text-zinc-500">Carico…</p>}
      </SectionLayout>
    );

  const style = s.style;
  const preset = presets.data?.find((p) => p.id === style?.preset);
  const samples = [...s.styleSamples.candidates].reverse();
  const cover = coverOf(s.styleSamples);
  const drawing = busy(s.styleSamples.status);
  const drawn = s.characters.filter((c) => c.sheet.candidates.length > 0).length;

  return (
    <SectionLayout title="Stile grafico" chat={chat}>
      {style ? (
        <div className="mb-12 grid gap-8 md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
          <button
            type="button"
            disabled={!cover}
            onClick={() => cover && setZoom({ src: storyImage(sid, cover.file, 2048), label: style.name })}
            className="relative aspect-[4/5] overflow-hidden rounded-2xl ring-1 ring-zinc-200 dark:ring-zinc-800"
          >
            {cover ? <StoryImage storyId={sid} file={cover.file} max={1000} alt={style.name} className="size-full object-cover" /> : <PresetArt id={style.preset} />}
            {drawing && <span className="absolute inset-x-0 bottom-3 mx-auto w-fit rounded-full bg-white/90 px-3 py-1.5 text-xs font-medium shadow dark:bg-zinc-900/90">Sto facendo una prova…</span>}
          </button>

          <aside className="space-y-5 text-sm">
            <div className="space-y-2">
              <p className="text-xs tracking-wide text-zinc-400 uppercase">In uso{preset ? ` · preset ${preset.label}` : " · stile personalizzato"}</p>
              <p className="text-2xl font-semibold tracking-tight">{style.name}</p>
              {preset && <p className="text-base leading-relaxed">{preset.description}</p>}
              {style.palette && <p className="leading-relaxed text-zinc-600 dark:text-zinc-400">Colori: {style.palette}</p>}
            </div>

            <div className="flex flex-wrap gap-2">
              {["Rendilo più ", "Colori più caldi", "Più contrasto e ombre nette", "Linee più sottili"].map((t) => (
                <button key={t} type="button" onClick={() => prefillChat(t)} className="rounded-full bg-zinc-100 px-3 py-1 text-xs text-zinc-600 hover:bg-accent-soft hover:text-accent dark:bg-zinc-800 dark:text-zinc-300">
                  {t.replace(/ $/, "…")}
                </button>
              ))}
            </div>

            <div>
              <button
                type="button"
                disabled={drawing || sample.isPending}
                onClick={() => sample.mutate()}
                className="rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-white transition hover:brightness-110 disabled:opacity-50"
              >
                {drawing ? "Prova in corso…" : "Fai una prova"}
              </button>
              <p className="mt-2 text-xs text-zinc-400">Una vignetta d'esempio a bassa qualità, per vedere come rende lo stile.</p>
              <ErrorNote error={sample.error} />
            </div>

            {changed && drawn > 0 && (
              <div className="rounded-xl bg-accent-soft px-4 py-3 dark:bg-orange-950">
                <p>
                  {drawn === 1 ? "Un personaggio è ancora disegnato" : `${drawn} personaggi sono ancora disegnati`} nello stile di prima.
                </p>
                <button type="button" onClick={() => prefillChat("Ridisegna tutti i personaggi nel nuovo stile, tenendoli uguali")} className="mt-1 font-medium text-accent hover:underline">
                  Ridisegnali nel nuovo stile
                </button>
              </div>
            )}
          </aside>
        </div>
      ) : (
        <p className="mb-8 max-w-2xl text-base leading-relaxed text-zinc-600 dark:text-zinc-400">
          Scegli lo stile prima dei personaggi: ogni immagine della storia lo segue. Parti da un preset e rifiniscilo con la chat, oppure descrivi alla chat uno stile tutto tuo.
        </p>
      )}

      {samples.length > 0 && (
        <section className="mb-12">
          <h2 className="mb-3 text-lg font-semibold">Prove</h2>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
            {samples.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setZoom({ src: storyImage(sid, v.file, 2048), label: "Prova di stile" })}
                className={cx("overflow-hidden rounded-xl ring-1 transition hover:ring-2 hover:ring-accent", v.id === cover?.id ? "ring-accent" : "ring-zinc-200 dark:ring-zinc-800")}
              >
                <StoryImage storyId={sid} file={v.file} max={600} alt="Prova di stile" className="aspect-[4/3] w-full object-cover" />
              </button>
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="mb-3 flex items-baseline gap-3">
          <h2 className="text-lg font-semibold">{style ? "Cambia stile" : "Preset"}</h2>
          <span className="text-xs text-zinc-400">un clic per usarlo, poi lo rifinisci con la chat</span>
        </div>
        <PresetPicker storyId={sid} current={style} drawnCharacters={drawn} onApplied={() => setChanged(true)} />
      </section>

      {zoom && <Lightbox {...zoom} onClose={() => setZoom(undefined)} />}
    </SectionLayout>
  );
}
