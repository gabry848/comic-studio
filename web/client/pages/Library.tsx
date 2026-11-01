import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { get, libraryImage, type ImageVersion, type LibraryItem, type StoryView } from "../api";
import { ChatPanel } from "../components/ChatPanel";
import { Lightbox } from "../components/Lightbox";
import { SectionLayout } from "../components/Shell";
import { backLinkClass, cardClass, SectionHeading } from "../components/section";
import { cx, Empty, ErrorNote } from "../components/ui";

/**
 * Libreria: personaggi, ambienti e stili pubblicati dalle storie e riusabili in
 * tutti i progetti. Qui si guardano; si pubblicano dalle sezioni della storia e
 * si usano dalla chat o dal pulsante "Dalla libreria" delle sezioni.
 */

type Kind = LibraryItem["kind"];

const KIND_LABEL: Record<Kind, string> = { character: "personaggio", location: "ambiente", style: "stile grafico", narrative: "stile narrativo" };
const TABS: { id: Kind | "all"; label: string }[] = [
  { id: "all", label: "Tutto" },
  { id: "character", label: "Personaggi" },
  { id: "location", label: "Ambienti" },
  { id: "style", label: "Stili grafici" },
  { id: "narrative", label: "Stili narrativi" },
];

/** Template completo come lo restituisce GET /library/:tid. */
interface LibraryTemplate {
  id: string;
  kind: Kind;
  name: string;
  version: number;
  data: Record<string, unknown>;
  images: (ImageVersion & { role: "sheet" | "upload" | "sample" | "outfit" | "view" })[];
  sourceStoryId?: string;
  publishedAt: string;
  updatedAt: string;
}

/** Campi del template mostrati all'autore (i prompt per il modello d'immagine restano nascosti). */
const DATA_FIELDS: [key: string, label: string][] = [
  ["description", "Descrizione"],
  ["personality", "Carattere"],
  ["palette", "Colori"],
  ["voice", "Voce"],
  ["tone", "Tono"],
  ["notes", "Note"],
];

const IMAGE_ROLE: Record<string, string> = { sheet: "model sheet", upload: "immagine caricata", sample: "prova di stile", outfit: "guardaroba", view: "vista del luogo" };

/** "3 versioni · 7 vestiti" per un personaggio pubblicato intero. */
function characterContents(data: Record<string, unknown>): string | undefined {
  const c = data.character as { sheet?: { candidates?: unknown[] }; outfits?: unknown[]; uploads?: unknown[] } | undefined;
  if (!c) return undefined;
  const n = (k: number, one: string, many: string) => (k ? `${k} ${k === 1 ? one : many}` : undefined);
  return [
    n(c.sheet?.candidates?.length ?? 0, "versione", "versioni"),
    n(c.outfits?.length ?? 0, "vestito", "vestiti"),
    n(c.uploads?.length ?? 0, "immagine caricata", "immagini caricate"),
  ]
    .filter(Boolean)
    .join(" · ");
}

const date = (iso: string) => new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "short", year: "numeric" });

export function LibraryPage() {
  const [kind, setKind] = useState<Kind | "all">("all");
  const [selected, setSelected] = useState<string>();
  const items = useQuery({
    queryKey: ["library", kind],
    queryFn: () => get<LibraryItem[]>(kind === "all" ? "/library" : `/library?kind=${kind}`),
  });
  // la libreria è comune a tutti i progetti: la chat non ha né progetto né storia
  const selectedName = items.data?.find((t) => t.id === selected)?.name;
  const chat = (
    <ChatPanel
      ctx={{ projectId: "", section: "library" }}
      variant="float"
      suggestions={
        selected
          ? selectedName ? [`Usa «${selectedName}» nella storia `, `Cosa contiene «${selectedName}»?`] : undefined
          : ["Cosa c'è nella libreria?", "Pubblica nella libreria il personaggio ", "Usa dalla libreria nella storia "]
      }
    />
  );

  if (selected)
    return (
      <SectionLayout
        title="Libreria"
        actions={
          <button type="button" onClick={() => setSelected(undefined)} className={backLinkClass}>
            ← Tutta la libreria
          </button>
        }
        chat={chat}
      >
        <TemplateView id={selected} />
      </SectionLayout>
    );

  return (
    <SectionLayout title="Libreria" chat={chat}>
      <p className="mb-6 max-w-2xl text-base leading-relaxed text-zinc-600 dark:text-zinc-400">
        Personaggi, ambienti e stili pubblicati dalle tue storie, pronti da riusare in qualsiasi progetto.
      </p>

      <div className="mb-6 flex flex-wrap items-center gap-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setKind(t.id)}
            className={cx(
              "rounded-full px-3 py-1 text-sm transition",
              kind === t.id ? "bg-accent-soft font-medium text-accent dark:bg-orange-950 dark:text-orange-300" : "text-zinc-500 hover:bg-zinc-100 hover:text-ink dark:hover:bg-zinc-800",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {items.error ? (
        <ErrorNote error={items.error} />
      ) : !items.data ? (
        <p className="text-sm text-zinc-500">Carico…</p>
      ) : items.data.length === 0 ? (
        <Empty title={kind === "all" ? "La libreria è vuota" : `Nessun ${TABS.find((t) => t.id === kind)!.label.toLowerCase()} nella libreria`}>
          Pubblica un personaggio, un ambiente o uno stile dalla sua sezione nella storia (menu «Altro…» → «Pubblica nella libreria»), oppure chiedilo alla chat.
        </Empty>
      ) : (
        <div className="grid grid-cols-2 gap-5 md:grid-cols-3 xl:grid-cols-4">
          {items.data.map((t) => (
            <TemplateCard key={t.id} t={t} onOpen={() => setSelected(t.id)} />
          ))}
        </div>
      )}
    </SectionLayout>
  );
}

function TemplateCard({ t, onOpen }: { t: LibraryItem; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="group block text-left">
      <div className="aspect-[4/5] overflow-hidden rounded-2xl bg-zinc-100 ring-1 ring-zinc-200 transition group-hover:ring-2 group-hover:ring-accent dark:bg-zinc-800 dark:ring-zinc-800">
        {t.cover ? (
          <img src={libraryImage(t.id, t.cover, 600)} alt={t.name} loading="lazy" className="size-full object-cover" />
        ) : (
          <div className="flex size-full items-center justify-center font-display text-6xl text-zinc-300 dark:text-zinc-600">{t.name.charAt(0)}</div>
        )}
      </div>
      <p className="mt-2 font-medium">{t.name}</p>
      <p className="text-xs text-zinc-500">
        {KIND_LABEL[t.kind]} · versione {t.version}
      </p>
    </button>
  );
}

/** Scheda di un template: immagini in primo piano, versione e storia da cui viene. */
function TemplateView({ id }: { id: string }) {
  const tpl = useQuery({ queryKey: ["library", "template", id], queryFn: () => get<LibraryTemplate>(`/library/${id}`) });
  const [zoom, setZoom] = useState<{ src: string; label: string }>();
  const t = tpl.data;
  if (tpl.error) return <ErrorNote error={tpl.error} />;
  if (!t) return <p className="text-sm text-zinc-500">Carico…</p>;

  const cover = t.images.find((i) => i.role === "sheet" || i.role === "sample") ?? t.images[0];
  const others = t.images.filter((i) => i !== cover);
  const fields = DATA_FIELDS.flatMap(([k, label]) => (typeof t.data[k] === "string" && (t.data[k] as string).trim() ? [[label, t.data[k] as string] as const] : []));
  const open = (img: ImageVersion) => setZoom({ src: libraryImage(t.id, img.file, 2048), label: t.name });

  return (
    <div className="space-y-10">
      <div className="grid gap-8 md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <button
          type="button"
          disabled={!cover}
          onClick={() => cover && open(cover)}
          className="aspect-[4/5] overflow-hidden rounded-2xl bg-zinc-100 ring-1 ring-zinc-200 transition enabled:hover:ring-2 enabled:hover:ring-accent dark:bg-zinc-800 dark:ring-zinc-800"
        >
          {cover ? (
            <img src={libraryImage(t.id, cover.file, 1000)} alt={t.name} className="size-full object-cover" />
          ) : (
            <div className="flex size-full items-center justify-center font-display text-6xl text-zinc-300 dark:text-zinc-600">{t.name.charAt(0)}</div>
          )}
        </button>

        <aside className="space-y-5 text-sm">
          <div className="space-y-2">
            <p className="text-xs tracking-wide text-zinc-400 uppercase">
              {KIND_LABEL[t.kind]} · versione {t.version}
            </p>
            <p className="text-2xl font-semibold tracking-tight">{t.name}</p>
            {characterContents(t.data) && <p className="text-zinc-500">Contiene: {characterContents(t.data)}</p>}
            {fields.map(([label, text]) => (
              <p key={label} className="leading-relaxed">
                <span className="text-zinc-400">{label}: </span>
                {text}
              </p>
            ))}
          </div>

          <dl className={cx(cardClass, "grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 p-4 text-sm")}>
            <dt className="text-zinc-400">Pubblicato</dt>
            <dd>{date(t.publishedAt)}</dd>
            {t.updatedAt !== t.publishedAt && (
              <>
                <dt className="text-zinc-400">Aggiornato</dt>
                <dd>{date(t.updatedAt)}</dd>
              </>
            )}
            <dt className="text-zinc-400">Da</dt>
            <dd>{t.sourceStoryId ? <SourceStory storyId={t.sourceStoryId} kind={t.kind} /> : <span className="text-zinc-400">storia sconosciuta</span>}</dd>
          </dl>

          <p className="text-xs text-zinc-400">Usarlo in una storia ne copia i dati: le modifiche lì non toccano la libreria.</p>
        </aside>
      </div>

      {others.length > 0 && (
        <section>
          <SectionHeading title="Altre immagini" hint="tocca un'immagine per ingrandirla" />
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
            {others.map((img) => (
              <button key={img.id} type="button" onClick={() => open(img)} className="group text-left">
                <img
                  src={libraryImage(t.id, img.file, 600)}
                  alt=""
                  loading="lazy"
                  className="aspect-[4/3] w-full rounded-xl bg-zinc-50 object-contain ring-1 ring-zinc-200 transition group-hover:ring-2 group-hover:ring-accent dark:bg-zinc-950 dark:ring-zinc-800"
                />
                <p className="mt-1 text-xs text-zinc-500">{IMAGE_ROLE[img.role] ?? img.role}</p>
              </button>
            ))}
          </div>
        </section>
      )}

      {zoom && <Lightbox {...zoom} onClose={() => setZoom(undefined)} />}
    </div>
  );
}

const KIND_SECTION: Record<Kind, string> = { character: "characters", location: "locations", style: "style", narrative: "narrative" };

/** Storia da cui è stato pubblicato il template, con il link se esiste ancora. */
function SourceStory({ storyId, kind }: { storyId: string; kind: Kind }) {
  const story = useQuery({ queryKey: ["story", storyId], queryFn: () => get<StoryView>(`/stories/${storyId}`), retry: false });
  const s = story.data?.story;
  if (story.error) return <span className="text-zinc-400">una storia non più disponibile</span>;
  if (!s) return <span className="text-zinc-400">…</span>;
  return s.projectId ? (
    <Link to={`/p/${s.projectId}/s/${s.id}/${KIND_SECTION[kind]}`} className="text-accent hover:underline">
      {s.title}
    </Link>
  ) : (
    <span>{s.title}</span>
  );
}
