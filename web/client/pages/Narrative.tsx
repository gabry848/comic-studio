import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useParams } from "react-router";
import { api, get, type LibraryItem, type NarrativeStyle, type Story } from "../api";
import { BibleBar, StyleAddCard } from "../components/BibleBar";
import { ChatPanel } from "../components/ChatPanel";
import { SectionLayout } from "../components/Shell";
import { AskChat, cardClass, ChatChips, headerButtonClass, Icon, ICON, MenuItem, OverlayActions, OverlayButton, SectionHeading, SectionLoading, useStory } from "../components/section";
import { askConfirm } from "../components/ConfirmDialog";
import { cx, ErrorNote } from "../components/ui";

/**
 * Sezione Stile narrativo: come viene raccontata la storia (voce, tono, ritmo,
 * dialoghi, regole) e le prove di scrittura. Niente moduli: si cambia tutto
 * parlando con la chat; qui restano i gesti piccoli (eliminare una prova,
 * pubblicare nella libreria).
 */

type StyleTest = Story["styleTests"][number];

const TITLE = "Stile narrativo";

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
  const story = useStory(sid);
  const refresh = () => qc.invalidateQueries({ queryKey: ["story", sid] });
  const run = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn(), onSuccess: refresh });
  const [menu, setMenu] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);

  const s = story.data?.story;
  if (!s) return <SectionLoading title={TITLE} error={story.error} />;

  const n = s.narrativeStyle;
  const filled = hasContent(n);
  const tests = [...s.styleTests].reverse();
  const fromTemplate = s.templateRefs.narrative;
  const chat = <ChatPanel ctx={{ projectId: pid, storyId: sid, section: "narrative" }} variant="float" />;

  return (
    <SectionLayout
      title={TITLE}
      actions={
        <div className="relative">
          <button type="button" onClick={() => setMenu((m) => !m)} className={headerButtonClass}>
            Altro…
          </button>
          {menu && (
            <div className="absolute right-0 z-10 mt-1 w-64 rounded-xl bg-white p-1 text-sm shadow-xl ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-700">
              <MenuItem onClick={() => (setMenu(false), setLibraryOpen(true))}>Usa uno stile dalla libreria</MenuItem>
              {filled && (
                <MenuItem onClick={() => (setMenu(false), run.mutate(() => api("POST", "/library/publish", { storyId: sid, kind: "narrative" })))}>
                  {fromTemplate ? "Pubblica una nuova versione nella libreria" : "Pubblica nella libreria"}
                </MenuItem>
              )}
              {fromTemplate && (
                <MenuItem
                  onClick={() =>
                    (setMenu(false), void askConfirm({ title: "Riprendere l'ultima versione dal template?", message: "Le modifiche fatte qui verranno sostituite.", confirmLabel: "Aggiorna", danger: true }).then((ok) => ok && run.mutate(() => api("POST", "/library/update", { storyId: sid, kind: "narrative" }))))
                  }
                >
                  Aggiorna dal template
                </MenuItem>
              )}
            </div>
          )}
        </div>
      }
      chat={chat}
    >
      <BibleBar pid={pid} sid={sid} section="narrative" />
      <ErrorNote error={run.error} />
      {libraryOpen && <LibraryPicker storyId={sid} onClose={() => setLibraryOpen(false)} onUsed={refresh} />}

      {filled && n ? (
        <div className="mb-12 space-y-6">
          <ChatChips items={["Rendilo più ", "Più ironico", "Dialoghi più asciutti", "Aggiungi una regola: "]} />
          <div className="grid gap-5 sm:grid-cols-2">
            {FIELDS.map((f) => (
              <div key={f.key} className={cx(cardClass, "space-y-2 p-5")}>
                <p className="text-xs tracking-wide text-zinc-400 uppercase">{f.label}</p>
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

          {(n.rules.length > 0 || n.examples.length > 0) && (
            <div className="grid gap-5 md:grid-cols-2">
              <div className={cx(cardClass, "space-y-3 p-5")}>
                <p className="text-xs tracking-wide text-zinc-400 uppercase">Regole</p>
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
                <p className="text-xs tracking-wide text-zinc-400 uppercase">Esempi</p>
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
          )}
        </div>
      ) : (
        <div className="mb-12 max-w-2xl space-y-4">
          <p className="text-base leading-relaxed text-zinc-600 dark:text-zinc-400">
            Lo stile narrativo decide come suonano didascalie e nuvolette: chi racconta, con che tono, a che ritmo, come parlano i personaggi. Descrivilo alla chat o fatti fare una proposta.
          </p>
          <ChatChips items={["Proponimi uno stile narrativo", "Voglio uno stile come ", "Ironico e veloce, poche didascalie", "Malinconico, con una voce narrante in prima persona"]} />
        </div>
      )}

      <section>
        <SectionHeading title="Prove" hint="testi di prova scritti nello stile, per sentire come suona">
          {tests.length > 0 && <ChatChips items={["Analizza l'ultima prova"]} />}
        </SectionHeading>
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {tests.map((t) => (
            <TestCard
              key={t.id}
              t={t}
              disabled={run.isPending}
              onDelete={() => void askConfirm({ title: "Eliminare questa prova?", confirmLabel: "Elimina", danger: true }).then((ok) => ok && run.mutate(() => api("DELETE", `/stories/${sid}/narrative/tests/${t.id}`)))}
            />
          ))}
          <StyleAddCard sid={sid} what="narrative" label={tests.length ? "Nuova prova" : "Scrivi la prima prova"} prompt="Scrivi una prova: " className="min-h-48" />
        </div>
      </section>
    </SectionLayout>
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

function TestCard({ t, disabled, onDelete }: { t: StyleTest; disabled: boolean; onDelete: () => void }) {
  return (
    <div className={cx(cardClass, "group relative flex flex-col")}>
      <OverlayActions>
        <OverlayButton label="Elimina la prova" danger disabled={disabled} onClick={onDelete}>
          <Icon d={ICON.trash} />
        </OverlayButton>
      </OverlayActions>
      <div className="bg-zinc-50 p-4 dark:bg-zinc-950">
        <Caption text={t.output} className="max-h-80 overflow-y-auto" />
      </div>
      <div className="space-y-2 p-4 text-sm">
        <p className="text-xs tracking-wide text-zinc-400 uppercase">Richiesta</p>
        <p className="leading-relaxed text-zinc-600 dark:text-zinc-400">{t.prompt}</p>
        {t.analysis ? (
          <details>
            <summary className="cursor-pointer text-xs text-zinc-500 hover:text-ink dark:hover:text-zinc-200">Analisi</summary>
            <p className="mt-2 leading-relaxed whitespace-pre-line text-zinc-600 dark:text-zinc-400">{t.analysis}</p>
          </details>
        ) : (
          <AskChat prompt="Analizza l'ultima prova">
            <span className="text-xs">Ancora nessuna analisi: chiedila alla chat.</span>
          </AskChat>
        )}
      </div>
    </div>
  );
}

/** Stili narrativi pubblicati nella libreria: un clic per usarli in questa storia. */
function LibraryPicker({ storyId, onClose, onUsed }: { storyId: string; onClose: () => void; onUsed: () => void }) {
  const items = useQuery({ queryKey: ["library", "narrative"], queryFn: () => get<LibraryItem[]>("/library?kind=narrative") });
  const use = useMutation({
    mutationFn: (tid: string) => api("POST", `/library/${tid}/use`, { storyId }),
    onSuccess: () => (onUsed(), onClose()),
  });
  return (
    <div className={cx(cardClass, "mb-8 p-4")}>
      <div className="mb-3 flex items-center">
        <p className="mr-auto text-sm font-medium">Stili narrativi dalla libreria</p>
        <button type="button" onClick={onClose} className="rounded-lg px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
          Chiudi
        </button>
      </div>
      {items.isLoading && <p className="text-sm text-zinc-500">Carico…</p>}
      {items.data?.length === 0 && <p className="text-sm text-zinc-500">La libreria non ha ancora stili narrativi: pubblica questo da Altro….</p>}
      <div className="flex flex-wrap gap-2">
        {items.data?.map((t) => (
          <button
            key={t.id}
            type="button"
            disabled={use.isPending}
            onClick={() => void askConfirm({ title: `Usare «${t.name}»?`, message: "Sostituisce lo stile narrativo di questa storia.", confirmLabel: "Usa questo stile" }).then((ok) => ok && use.mutate(t.id))}
            className="rounded-full bg-zinc-100 px-3 py-1.5 text-sm hover:bg-accent-soft hover:text-accent disabled:opacity-50 dark:bg-zinc-800"
          >
            {t.name} <span className="text-xs text-zinc-400">v{t.version}</span>
          </button>
        ))}
      </div>
      <ErrorNote error={items.error ?? use.error} />
    </div>
  );
}
