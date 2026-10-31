import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, coverOf, get, libraryImage, storyImage, type Character, type LibraryItem, type StoryView } from "../api";

type Outfit = Character["outfits"][number];

const busy = (status: string) => status === "queued" || status === "generating";
import { ChatPanel } from "../components/ChatPanel";
import { SectionLayout } from "../components/Shell";
import { Lightbox } from "../components/Lightbox";
import { StoryImage } from "../components/StoryImage";
import { PresetPicker } from "../components/StylePresets";
import { cx, ErrorNote, Spinner } from "../components/ui";
import { prefillChat } from "../events";

/**
 * Sezione Personaggi: le immagini dei personaggi in primo piano, niente
 * moduli. Si modifica tutto parlando con la chat fluttuante in fondo; qui
 * restano solo i gesti visivi (scegliere una versione, caricare un'immagine).
 */

const ROLE_LABEL: Record<Character["role"], string> = { protagonist: "protagonista", main: "principale", secondary: "secondario", extra: "comparsa" };

const drawing = (c: Character) => c.sheet.status === "queued" || c.sheet.status === "generating";

export function Characters() {
  const { pid, sid, cid } = useParams() as { pid: string; sid: string; cid?: string };
  const qc = useQueryClient();
  const story = useQuery({
    queryKey: ["story", sid],
    queryFn: () => get<StoryView>(`/stories/${sid}`),
    // mentre si disegna, ricontrolla anche senza eventi live (riconnessioni, server riavviato)
    refetchInterval: (q) =>
      q.state.data?.story.characters.some((c) => drawing(c) || c.outfits.some((o) => busy(o.image.status))) ? 5000 : false,
  });
  const s = story.data?.story;
  const selected = s?.characters.find((c) => c.id === cid);
  const refresh = () => qc.invalidateQueries({ queryKey: ["story", sid] });
  const [libraryOpen, setLibraryOpen] = useState(false);

  const chat = <ChatPanel ctx={{ projectId: pid, storyId: sid, section: "characters", entityKind: selected ? "character" : undefined, entityId: selected?.id }} variant="float" />;

  if (story.error)
    return (
      <SectionLayout title="Personaggi" chat={null}>
        <ErrorNote error={story.error} />
      </SectionLayout>
    );
  if (!s)
    return (
      <SectionLayout title="Personaggi" chat={null}>
        <p className="text-sm text-zinc-500">Carico…</p>
      </SectionLayout>
    );

  if (selected) {
    return (
      <SectionLayout
        title={selected.name}
        actions={
          <>
            <Link to={`/p/${pid}/s/${sid}/characters`} className="rounded-lg px-2 py-1 text-sm text-zinc-500 hover:bg-zinc-100 hover:text-ink dark:hover:bg-zinc-800">
              ← Tutti i personaggi
            </Link>
            <DeleteCharacter storyId={sid} c={selected} backTo={`/p/${pid}/s/${sid}/characters`} onDone={refresh} />
          </>
        }
        chat={chat}
      >
        <CharacterView storyId={sid} c={selected} onChanged={refresh} />
      </SectionLayout>
    );
  }

  return (
    <SectionLayout
      title="Personaggi"
      actions={
        <button type="button" onClick={() => setLibraryOpen((o) => !o)} className="rounded-lg px-2.5 py-1 text-sm text-zinc-500 hover:bg-zinc-100 hover:text-ink dark:hover:bg-zinc-800">
          Dalla libreria
        </button>
      }
      chat={chat}
    >
      {!s.style && (
        <section className="mb-8 rounded-2xl bg-accent-soft/60 p-5 dark:bg-orange-950/40">
          <p className="font-medium">Prima scegli lo stile grafico</p>
          <p className="mb-4 text-sm text-zinc-600 dark:text-zinc-400">
            I personaggi vengono disegnati in questo stile. Lo rifinisci quando vuoi nella sezione{" "}
            <Link to={`/p/${pid}/s/${sid}/style`} className="text-accent hover:underline">
              Stile grafico
            </Link>
            .
          </p>
          <PresetPicker storyId={sid} drawnCharacters={0} compact onApplied={refresh} />
        </section>
      )}
      {libraryOpen && <LibraryPicker storyId={sid} onClose={() => setLibraryOpen(false)} onUsed={refresh} />}
      <div className="grid grid-cols-2 gap-5 md:grid-cols-3 xl:grid-cols-4">
        {s.characters.map((c) => (
          <CharacterCard key={c.id} storyId={sid} c={c} to={`/p/${pid}/s/${sid}/characters/${c.id}`} />
        ))}
        <button
          type="button"
          onClick={() => prefillChat(s.characters.length ? "Aggiungi un personaggio: " : "Crea i personaggi principali della storia")}
          className="flex aspect-[4/5] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-zinc-300 text-sm text-zinc-500 transition hover:border-accent hover:text-accent dark:border-zinc-700"
        >
          <span className="text-3xl leading-none">+</span>
          {s.characters.length ? "Nuovo personaggio" : "Crea i personaggi"}
        </button>
      </div>
    </SectionLayout>
  );
}

/** Figura del personaggio: ritagliata dalla model sheet, oppure la sua immagine caricata. */
function Portrait({ storyId, c, max = 700, className }: { storyId: string; c: Character; max?: number; className?: string }) {
  const sheet = coverOf(c.sheet);
  const cover = sheet ?? c.uploads.at(-1);
  const isSheet = Boolean(sheet && sheet.engine !== "upload");
  return (
    <div className={cx("relative overflow-hidden bg-zinc-100 dark:bg-zinc-800", className)}>
      {cover ? (
        <StoryImage
          storyId={storyId}
          file={cover.file}
          max={max}
          variant={isSheet ? "figure" : undefined}
          alt={c.name}
          className={cx("size-full object-cover transition", drawing(c) && "opacity-40 blur-[1px]")}
        />
      ) : (
        <div className={cx("flex size-full items-center justify-center font-display text-6xl text-zinc-300 dark:text-zinc-600", drawing(c) && "animate-pulse")}>{c.name.charAt(0)}</div>
      )}
      {drawing(c) && <DrawingEffect hasImage={Boolean(cover)} />}
      {c.sheet.status === "failed" && (
        <div className="absolute inset-x-2 bottom-2 rounded-lg bg-red-50/95 px-2 py-1 text-xs text-red-700 dark:bg-red-950/95 dark:text-red-300">Immagine non riuscita: chiedi alla chat di riprovare.</div>
      )}
    </div>
  );
}

/** Effetto "sto disegnando": velo che respira, riflesso che scorre e pennino che gira. */
function DrawingEffect({ hasImage }: { hasImage: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {!hasImage && (
        <div className="absolute inset-0 bg-[linear-gradient(120deg,var(--color-accent-soft),#e0e7ff,#fef3c7,var(--color-accent-soft))] bg-[length:300%_300%] opacity-80 [animation:drift_4s_ease-in-out_infinite] dark:opacity-20" />
      )}
      <div className="absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/70 to-transparent [animation:shimmer_1.8s_ease-in-out_infinite] dark:via-white/20" />
      <div className="absolute inset-x-0 bottom-3 flex justify-center">
        <span className="flex items-center gap-2 rounded-full bg-white/90 px-3 py-1.5 text-xs font-medium shadow dark:bg-zinc-900/90">
          <svg viewBox="0 0 24 24" className="size-4 animate-spin text-accent [animation-duration:2.4s]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" />
          </svg>
          Sto disegnando…
        </span>
      </div>
    </div>
  );
}

function CharacterCard({ storyId, c, to }: { storyId: string; c: Character; to: string }) {
  return (
    <Link to={to} className="group block">
      <Portrait storyId={storyId} c={c} max={600} className="aspect-[4/5] rounded-2xl ring-1 ring-zinc-200 transition group-hover:ring-2 group-hover:ring-accent dark:ring-zinc-800" />
      <p className="mt-2 font-medium">{c.name}</p>
      <p className="text-xs text-zinc-500">{ROLE_LABEL[c.role]}</p>
    </Link>
  );
}

function CharacterView({ storyId, c, onChanged }: { storyId: string; c: Character; onChanged: () => void }) {
  const run = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn(), onSuccess: onChanged });
  const fileRef = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState(false);
  const versions = c.sheet.candidates;
  const sheet = coverOf(c.sheet);
  const isSheet = Boolean(sheet && sheet.engine !== "upload");
  const [zoom, setZoom] = useState<{ src: string; label: string }>();
  // guardaroba della versione scelta: il suo vestito di base, quelli per tutte le versioni e quelli solo suoi
  const mainId = sheet ? (c.mainOutfits[sheet.id] ?? c.outfits.find((o) => o.baseOf === sheet.id)?.id) : undefined;
  const rank = (o: Outfit) => (o.id === mainId ? 0 : o.baseOf ? 1 : 2);
  const ownOutfits = c.outfits
    .filter((o) => o.scope !== "version" || !o.sheetIds.length || (sheet && o.sheetIds.includes(sheet.id)))
    .sort((a, b) => rank(a) - rank(b));
  const otherOutfits = c.outfits.filter((o) => !ownOutfits.includes(o) && !o.baseOf);

  const upload = (files: FileList | null) =>
    run.mutate(async () => {
      for (const f of Array.from(files ?? [])) {
        const fd = new FormData();
        fd.append("file", f);
        await api("POST", `/stories/${storyId}/cast/character/${c.id}/uploads`, fd);
      }
    });

  return (
    <div className="space-y-10">
    <div className="grid gap-8 md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,22rem)_minmax(0,1fr)_auto]">
      <Portrait storyId={storyId} c={c} max={1000} className="aspect-[4/5] rounded-2xl ring-1 ring-zinc-200 dark:ring-zinc-800" />

      <aside className="space-y-5 text-sm">
        <div className="space-y-2">
          <p className="text-xs tracking-wide text-zinc-400 uppercase">{ROLE_LABEL[c.role]}</p>
          {c.description ? (
            <p className="text-base leading-relaxed">{c.description}</p>
          ) : (
            <button type="button" onClick={() => prefillChat(`Scrivi la descrizione di ${c.name}`)} className="text-left text-zinc-400 hover:text-accent">
              Ancora nessuna descrizione: chiedila alla chat.
            </button>
          )}
          {c.personality && <p className="leading-relaxed text-zinc-600 italic dark:text-zinc-400">{c.personality}</p>}
        </div>

        <div className="flex flex-wrap gap-2">
          {["Cambia l'aspetto: ", "Fammi altre 3 versioni", "Rendilo più espressivo"].map((s) => (
            <button key={s} type="button" onClick={() => prefillChat(s)} className="rounded-full bg-zinc-100 px-3 py-1 text-xs text-zinc-600 hover:bg-accent-soft hover:text-accent dark:bg-zinc-800 dark:text-zinc-300">
              {s.replace(/: $/, "…")}
            </button>
          ))}
        </div>

        <div>
          <p className="mb-2 text-xs text-zinc-500">Le tue immagini di riferimento</p>
          <div className="flex flex-wrap gap-2">
            {c.uploads.map((u) => (
              <div key={u.id} className="group relative size-16 overflow-hidden rounded-lg ring-1 ring-zinc-200 dark:ring-zinc-800">
                <StoryImage storyId={storyId} file={u.file} max={200} alt="" className="size-full object-cover" />
                <button
                  type="button"
                  aria-label="Togli"
                  onClick={() => run.mutate(() => api("DELETE", `/stories/${storyId}/cast/character/${c.id}/uploads/${u.id}`))}
                  className="absolute top-0.5 right-0.5 hidden size-5 items-center justify-center rounded-full bg-black/60 text-xs text-white group-hover:flex"
                >
                  ×
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex size-16 items-center justify-center rounded-lg border-2 border-dashed border-zinc-300 text-xl text-zinc-400 hover:border-accent hover:text-accent dark:border-zinc-700"
              aria-label="Carica un'immagine"
            >
              +
            </button>
            <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
          </div>
          {c.uploads.length > 0 && <p className="mt-2 text-xs text-zinc-400">La chat le usa come riferimento quando ridisegna {c.name}.</p>}
        </div>

        <div className="relative">
          <button type="button" onClick={() => setMenu((m) => !m)} className="rounded-lg px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
            Altro…
          </button>
          {menu && (
            <div className="absolute left-0 z-10 mt-1 w-56 rounded-xl bg-white p-1 text-sm shadow-xl ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-700">
              <MenuItem onClick={() => (setMenu(false), run.mutate(() => api("POST", "/library/publish", { storyId, kind: "character", entityId: c.id })))}>
                {c.templateRef ? "Pubblica una nuova versione nella libreria" : "Pubblica nella libreria"}
              </MenuItem>
              {c.templateRef && (
                <MenuItem
                  onClick={() =>
                    (setMenu(false), confirm("Riprendere l'ultima versione dal template? Le modifiche fatte qui verranno sostituite.") && run.mutate(() => api("POST", "/library/update", { storyId, kind: "character", entityId: c.id })))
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
        {versions.length > 1 && (
          <section className="md:col-span-2 xl:col-span-1">
            <p className="mb-2 text-xs tracking-wide text-zinc-400 uppercase">Versioni</p>
            <div className="-m-1 flex gap-3 overflow-x-auto p-1 xl:max-h-[27.5rem] xl:flex-col xl:overflow-x-visible xl:overflow-y-auto">
              {[...versions].reverse().map((v) => (
                <button
                  key={v.id}
                  type="button"
                  disabled={run.isPending}
                  title={v.id === c.sheet.approvedId ? "Versione in uso" : "Usa questa versione per le vignette"}
                  onClick={() => v.id !== c.sheet.approvedId && run.mutate(() => api("POST", `/stories/${storyId}/design/approve`, { kind: "character", id: c.id, imageId: v.id }))}
                  className={cx("relative w-24 shrink-0 overflow-hidden rounded-xl ring-2 transition xl:w-20", v.id === c.sheet.approvedId ? "ring-accent" : "ring-transparent hover:ring-zinc-300")}
                >
                  <StoryImage storyId={storyId} file={v.file} max={300} variant={v.engine === "upload" ? undefined : "figure"} alt="" className="aspect-[4/5] w-full object-cover" />
                  {v.refs.some((r) => r.includes("/uploads/")) && (
                    <span title="Disegnata dalle tue foto" className="absolute right-1 bottom-1 flex size-5 items-center justify-center rounded-full bg-black/60 text-white">
                      <svg viewBox="0 0 24 24" className="size-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
                        <circle cx="12" cy="13" r="3.5" />
                      </svg>
                    </span>
                  )}
                </button>
              ))}
            </div>
          </section>
        )}
    </div>

      <section>
        <div className="mb-3 flex items-baseline gap-3">
          <h2 className="text-lg font-semibold">Tutte le viste</h2>
          {isSheet && <span className="text-xs text-zinc-400">tocca l'immagine per ingrandirla</span>}
        </div>
        {isSheet && sheet ? (
          <button
            type="button"
            onClick={() => setZoom({ src: storyImage(storyId, sheet.file, 2048), label: `${c.name} · tutte le viste` })}
            className="block w-full overflow-hidden rounded-2xl ring-1 ring-zinc-200 transition hover:ring-2 hover:ring-accent dark:ring-zinc-800"
          >
            <StoryImage storyId={storyId} file={sheet.file} max={1800} alt={`Tutte le viste di ${c.name}`} className="w-full" />
          </button>
        ) : (
          <p className="text-sm text-zinc-400">{drawing(c) ? "Le viste arrivano appena finisce il disegno." : "Le viste compaiono con la prima immagine disegnata: chiedila alla chat."}</p>
        )}
      </section>

      <section>
        <div className="mb-3 flex items-baseline gap-3">
          <h2 className="text-lg font-semibold">Guardaroba</h2>
          <span className="text-xs text-zinc-400">stesso viso e stesso fisico, vestiti diversi · si vedono quelli della versione scelta</span>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {ownOutfits.map((o) => (
            <OutfitCard
              key={o.id}
              storyId={storyId}
              c={c}
              o={o}
              sheetId={sheet?.id}
              isMain={o.id === mainId}
              busy={run.isPending}
              onZoom={(file) => setZoom({ src: storyImage(storyId, file, 2048), label: `${c.name} · ${o.name}` })}
              onAction={(fn) => run.mutate(fn)}
            />
          ))}
          <button
            type="button"
            onClick={() => prefillChat(`Aggiungi un vestito a ${c.name}: `)}
            className="flex min-h-40 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-zinc-300 text-sm text-zinc-500 transition hover:border-accent hover:text-accent dark:border-zinc-700"
          >
            <span className="text-2xl leading-none">+</span>
            Aggiungi un vestito
          </button>
        </div>
        {otherOutfits.length > 0 && (
          <details className="mt-4">
            <summary className="cursor-pointer text-sm text-zinc-500 hover:text-ink dark:hover:text-zinc-200">
              {otherOutfits.length === 1 ? "1 vestito di un'altra versione" : `${otherOutfits.length} vestiti di altre versioni`}
            </summary>
            <div className="mt-3 grid gap-4 opacity-80 sm:grid-cols-2 xl:grid-cols-3">
              {otherOutfits.map((o) => (
                <OutfitCard
                  key={o.id}
                  storyId={storyId}
                  c={c}
                  o={o}
                  sheetId={o.sheetIds.at(-1)}
                  foreignVersions={o.sheetIds.map((id) => versions.findIndex((v) => v.id === id) + 1).filter((n) => n > 0)}
                  busy={run.isPending}
                  onZoom={(file) => setZoom({ src: storyImage(storyId, file, 2048), label: `${c.name} · ${o.name}` })}
                  onAction={(fn) => run.mutate(fn)}
                />
              ))}
            </div>
          </details>
        )}
      </section>

      {zoom && <Lightbox {...zoom} onClose={() => setZoom(undefined)} />}
    </div>
  );
}

function OutfitCard({
  storyId,
  c,
  o,
  sheetId,
  isMain,
  foreignVersions,
  busy: disabled,
  onZoom,
  onAction,
}: {
  storyId: string;
  c: Character;
  o: Outfit;
  /** Versione del personaggio di cui mostrare il vestito. */
  sheetId?: string;
  /** È il vestito principale della versione scelta. */
  isMain?: boolean;
  /** Numeri delle versioni, per i vestiti che appartengono solo ad altre versioni. */
  foreignVersions?: number[];
  busy: boolean;
  onZoom: (file: string) => void;
  onAction: (fn: () => Promise<unknown>) => void;
}) {
  const own = sheetId ? [...o.image.candidates].reverse().find((v) => v.basedOn === sheetId) : undefined;
  const foreignVersion = foreignVersions !== undefined;
  const onlyLabel = foreignVersions
    ? foreignVersions.length === 1
      ? `solo la versione ${foreignVersions[0]}`
      : `solo le versioni ${foreignVersions.slice(0, -1).join(", ")} e ${foreignVersions.at(-1)}`
    : o.sheetIds.length > 1
      ? `solo ${o.sheetIds.length} versioni`
      : "solo questa versione";
  const older = own ? undefined : coverOf(o.image);
  const img = own ?? older;
  const generating = busy(o.image.status);
  const base = `/stories/${storyId}/cast/character/${c.id}/outfits`;
  const setScope = (scope: Outfit["scope"]) => onAction(() => api("POST", base, { id: o.id, name: o.name, scope }));
  const draw = () => onAction(() => api("POST", `${base}/generate`, { outfitIds: [o.id] }));
  return (
    <div className="group overflow-hidden rounded-2xl bg-white ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800">
      <div className="relative aspect-[3/2] bg-zinc-50 dark:bg-zinc-950">
        <button type="button" disabled={!img} onClick={() => img && onZoom(img.file)} aria-label={`Ingrandisci ${o.name}`} className="block size-full">
          {img && <StoryImage storyId={storyId} file={img.file} max={900} alt={o.name} className={cx("size-full", (generating || older) && "opacity-40")} />}
        </button>
        {generating && <DrawingEffect hasImage={Boolean(img)} />}

        {isMain ? (
          <span className="absolute top-2 left-2 flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-white shadow-sm">
            <OutfitIcon d={STAR} filled /> principale
          </span>
        ) : (
          older &&
          !generating && (
            <span className="absolute top-2 left-2 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-medium text-zinc-600 shadow-sm dark:bg-zinc-900/90 dark:text-zinc-300">
              di una versione precedente
            </span>
          )
        )}

        <div className="absolute top-2 right-2 flex gap-1 transition pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:focus-within:opacity-100">
          {own && !generating && !foreignVersion && (
            <OverlayButton label="Ridisegna" disabled={disabled} onClick={draw}>
              <OutfitIcon d="M20 11a8 8 0 00-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0014.3 4.9L20 16M20 20v-4h-4" />
            </OverlayButton>
          )}
          {!isMain && !foreignVersion && (
            <OverlayButton label="Rendi principale" disabled={disabled} onClick={() => onAction(() => api("POST", `${base}/${o.id}/default`, {}))}>
              <OutfitIcon d={STAR} />
            </OverlayButton>
          )}
          <OverlayButton
            label="Elimina"
            danger
            disabled={disabled}
            onClick={() =>
              confirm(`Eliminare «${o.name}» dal guardaroba?${o.baseOf ? " È il vestito con cui è disegnata questa versione." : ""}`) &&
              onAction(() => api("DELETE", `${base}/${o.id}`))
            }
          >
            <OutfitIcon d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
          </OverlayButton>
        </div>

        {!own && !generating && !foreignVersion && (
          <button
            type="button"
            disabled={disabled}
            onClick={draw}
            className="absolute inset-0 m-auto h-fit w-fit rounded-full bg-white/95 px-3 py-1.5 text-xs font-medium shadow ring-1 ring-zinc-200 transition hover:text-accent disabled:opacity-50 dark:bg-zinc-900/95 dark:ring-zinc-700"
          >
            {older ? "Disegna per questa versione" : "Disegna"}
          </button>
        )}
      </div>

      <div className="space-y-1 p-3">
        <div className="flex items-center gap-2">
          <p className="mr-auto min-w-0 truncate font-medium">{o.name}</p>
          {o.baseOf ? (
            <span className="shrink-0 text-[11px] text-zinc-400" title="Il vestito con cui è disegnata questa versione del personaggio">
              di questa versione
            </span>
          ) : (
            <label className="relative flex shrink-0 items-center text-[11px] text-zinc-500" title="Tutte le versioni: si ridisegna da solo per ogni nuova versione del personaggio">
              <select
                value={o.scope}
                disabled={disabled}
                onChange={(e) => setScope(e.target.value as Outfit["scope"])}
                aria-label="Per quali versioni del personaggio"
                className="cursor-pointer appearance-none rounded-md bg-transparent py-0.5 pr-4 pl-1.5 outline-none hover:bg-zinc-100 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-default dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              >
                <option value="all">tutte le versioni</option>
                <option value="version">{onlyLabel}</option>
              </select>
              <svg viewBox="0 0 24 24" className="pointer-events-none absolute right-0.5 size-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <path d="M6 9l6 6 6-6" />
              </svg>
            </label>
          )}
        </div>
        {o.description && <p className="text-xs leading-relaxed text-zinc-500">{o.description}</p>}
        {o.image.status === "failed" && <p className="text-xs text-red-600">Non riuscito: {o.image.error}</p>}
      </div>
    </div>
  );
}

const STAR = "M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z";

function OutfitIcon({ d, filled }: { d: string; filled?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

/** Pulsante tondo sopra l'immagine (azioni rapide del vestito). */
function OverlayButton({ label, onClick, disabled, danger, children }: { label: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cx("flex size-7 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition hover:bg-black/75 disabled:opacity-40", danger && "hover:bg-red-600")}
    >
      {children}
    </button>
  );
}

function SmallButton({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className="rounded-md px-2 py-1 text-xs text-zinc-600 ring-1 ring-zinc-200 hover:bg-zinc-50 disabled:opacity-50 dark:text-zinc-300 dark:ring-zinc-700 dark:hover:bg-zinc-800">
      {children}
    </button>
  );
}

/** Elimina il personaggio dalla storia, dopo conferma (le immagini restano su disco). */
function DeleteCharacter({ storyId, c, backTo, onDone }: { storyId: string; c: Character; backTo: string; onDone: () => void }) {
  const nav = useNavigate();
  const remove = useMutation({
    mutationFn: () => api<{ usedInPanels: number }>("DELETE", `/stories/${storyId}/cast/character/${c.id}`),
    onSuccess: () => {
      onDone();
      nav(backTo);
    },
  });
  return (
    <button
      type="button"
      disabled={remove.isPending}
      title={remove.error ? (remove.error as Error).message : undefined}
      onClick={() => {
        if (confirm(`Eliminare ${c.name} dalla storia? Le sue immagini restano salvate su disco, ma il personaggio sparisce dal cast.`)) remove.mutate();
      }}
      className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm text-red-600 ring-1 ring-red-200 hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:ring-red-900 dark:hover:bg-red-950"
    >
      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
      </svg>
      {remove.isPending ? "Elimino…" : "Elimina"}
    </button>
  );
}

function MenuItem({ children, onClick, danger }: { children: React.ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={cx("block w-full rounded-lg px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800", danger && "text-red-600")}>
      {children}
    </button>
  );
}

function LibraryPicker({ storyId, onClose, onUsed }: { storyId: string; onClose: () => void; onUsed: () => void }) {
  const items = useQuery({ queryKey: ["library", "character"], queryFn: () => get<LibraryItem[]>("/library?kind=character") });
  const use = useMutation({ mutationFn: (tid: string) => api("POST", `/library/${tid}/use`, { storyId }), onSuccess: () => (onUsed(), onClose()) });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="mb-6 rounded-2xl bg-white p-4 ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800">
      <p className="mb-3 text-sm font-medium">Personaggi dalla libreria</p>
      {items.data?.length === 0 && <p className="text-sm text-zinc-500">La libreria è vuota: pubblica un personaggio dalla sua pagina (Altro…).</p>}
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
        {items.data?.map((t) => (
          <button key={t.id} type="button" disabled={use.isPending} onClick={() => use.mutate(t.id)} className="text-left">
            {t.cover ? <img src={libraryImage(t.id, t.cover, 300)} alt="" className="aspect-[4/5] w-full rounded-xl object-cover ring-1 ring-zinc-200 hover:ring-2 hover:ring-accent" /> : <div className="aspect-[4/5] rounded-xl bg-zinc-100" />}
            <p className="mt-1 text-sm">{t.name}</p>
          </button>
        ))}
      </div>
      <ErrorNote error={use.error} />
    </div>
  );
}
