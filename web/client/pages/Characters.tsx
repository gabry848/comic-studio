import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, coverOf, get, libraryImage, type Character, type LibraryItem, type StoryView } from "../api";
import { ChatPanel } from "../components/ChatPanel";
import { SectionLayout } from "../components/Shell";
import { StoryImage } from "../components/StoryImage";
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
  const story = useQuery({ queryKey: ["story", sid], queryFn: () => get<StoryView>(`/stories/${sid}`) });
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
          <Link to={`/p/${pid}/s/${sid}/characters`} className="rounded-lg px-2 py-1 text-sm text-zinc-500 hover:bg-zinc-100 hover:text-ink dark:hover:bg-zinc-800">
            ← Tutti i personaggi
          </Link>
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
        <button
          type="button"
          onClick={() => prefillChat("Scegli uno stile grafico adatto alla storia e disegna i personaggi")}
          className="mb-6 w-full rounded-2xl bg-accent-soft px-4 py-3 text-left text-sm dark:bg-orange-950"
        >
          <span className="font-medium">Manca lo stile grafico.</span> Dillo alla chat (es. «stile ligne claire, colori pastello») o lascia che lo scelga lei.
        </button>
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
        <div className="flex size-full items-center justify-center font-display text-6xl text-zinc-300 dark:text-zinc-600">{c.name.charAt(0)}</div>
      )}
      {drawing(c) && (
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="flex items-center gap-2 rounded-full bg-white/90 px-3 py-1.5 text-xs font-medium shadow dark:bg-zinc-900/90">
            <Spinner className="text-accent" /> Sto disegnando…
          </span>
        </div>
      )}
      {c.sheet.status === "failed" && (
        <div className="absolute inset-x-2 bottom-2 rounded-lg bg-red-50/95 px-2 py-1 text-xs text-red-700 dark:bg-red-950/95 dark:text-red-300">Immagine non riuscita: chiedi alla chat di riprovare.</div>
      )}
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
  const nav = useNavigate();
  const run = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn(), onSuccess: onChanged });
  const fileRef = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState(false);
  const versions = c.sheet.candidates;
  const sheet = coverOf(c.sheet);
  const [allViews, setAllViews] = useState(false);

  const upload = (files: FileList | null) =>
    run.mutate(async () => {
      for (const f of Array.from(files ?? [])) {
        const fd = new FormData();
        fd.append("file", f);
        await api("POST", `/stories/${storyId}/cast/character/${c.id}/uploads`, fd);
      }
    });

  return (
    <div className="grid gap-8 md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <div>
        <Portrait storyId={storyId} c={c} max={1000} className="aspect-[4/5] rounded-2xl ring-1 ring-zinc-200 dark:ring-zinc-800" />
        {sheet && sheet.engine !== "upload" && (
          <div className="mt-3">
            <button type="button" onClick={() => setAllViews((v) => !v)} className="text-xs text-zinc-500 hover:text-ink">
              {allViews ? "Nascondi le altre viste" : "Mostra tutte le viste"}
            </button>
            {allViews && <StoryImage storyId={storyId} file={sheet.file} max={1600} alt={`Tutte le viste di ${c.name}`} className="mt-2 w-full rounded-xl ring-1 ring-zinc-200 dark:ring-zinc-800" />}
          </div>
        )}
        {versions.length > 1 && (
          <div className="mt-4">
            <p className="mb-2 text-xs text-zinc-500">Versioni: tocca quella che preferisci</p>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {[...versions].reverse().map((v) => (
                <button
                  key={v.id}
                  type="button"
                  disabled={run.isPending}
                  onClick={() => v.id !== c.sheet.approvedId && run.mutate(() => api("POST", `/stories/${storyId}/design/approve`, { kind: "character", id: c.id, imageId: v.id }))}
                  className={cx("w-20 shrink-0 overflow-hidden rounded-xl ring-2 transition", v.id === c.sheet.approvedId ? "ring-accent" : "ring-transparent hover:ring-zinc-300")}
                >
                  <StoryImage storyId={storyId} file={v.file} max={300} variant={v.engine === "upload" ? undefined : "figure"} alt="" className="aspect-[4/5] w-full object-cover" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <aside className="space-y-5 text-sm">
        <div className="space-y-2">
          <p className="text-xs tracking-wide text-zinc-400 uppercase">{ROLE_LABEL[c.role]}</p>
          {c.visual ? <p className="leading-relaxed">{c.visual}</p> : <p className="text-zinc-400">Nessuna descrizione: dilla alla chat.</p>}
          {c.outfit && <p className="leading-relaxed text-zinc-600 dark:text-zinc-400">{c.outfit}</p>}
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
              <MenuItem
                danger
                onClick={() =>
                  (setMenu(false),
                  confirm(`Togliere ${c.name} dalla storia? Le immagini restano su disco.`) &&
                    run.mutate(async () => {
                      await api("DELETE", `/stories/${storyId}/cast/character/${c.id}`);
                      nav("..", { relative: "path" });
                    }))
                }
              >
                Togli dalla storia
              </MenuItem>
            </div>
          )}
        </div>
        <ErrorNote error={run.error} />
      </aside>
    </div>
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
