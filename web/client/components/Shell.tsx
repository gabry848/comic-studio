import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useParams } from "react-router";
import { get, type Project, type StorySummary } from "../api";
import { attachToChat, useLiveEvents } from "../events";
import { BIBLE_SECTIONS, useProjectBible } from "./BibleBar";
import { ConfirmHost } from "./ConfirmDialog";
import { WorkHost } from "./WorkHost";
import { cx } from "./ui";

/** Layout: barra laterale (progetto → storie → sezioni, apribili) e area principale. */

export const STORY_SECTIONS: { group: string; items: { id: string; label: string }[] }[] = [
  { group: "", items: [{ id: "overview", label: "Panoramica" }] },
  { group: "Universo della storia", items: [
    { id: "characters", label: "Personaggi" },
    { id: "locations", label: "Ambienti" },
    { id: "style", label: "Stile grafico" },
    { id: "narrative", label: "Stile narrativo" },
  ] },
  { group: "Racconto", items: [
    { id: "plot", label: "Trama" },
    { id: "storyboard", label: "Bozze e storyboard" },
    { id: "production", label: "Produzione" },
    { id: "reader", label: "Lettura ed export" },
  ] },
];

const NAV_KEY = "comic-studio:sidebar";

const logoClass = "px-2 font-display text-2xl tracking-wide whitespace-nowrap text-accent";

const navClass = ({ isActive }: { isActive: boolean }) =>
  cx(
    "block rounded-md px-2.5 py-1.5 text-sm",
    isActive ? "bg-accent-soft font-medium text-accent dark:bg-orange-950 dark:text-orange-300" : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800",
  );

export function Shell() {
  useLiveEvents();
  const { pid, sid } = useParams();
  const project = useQuery({ queryKey: ["project", pid], queryFn: () => get<{ project: Project; stories: StorySummary[] }>(`/projects/${pid}`), enabled: Boolean(pid) });
  const bible = useProjectBible(pid);
  const [navOpen, setNavOpen] = useState(() => {
    try {
      return localStorage.getItem(NAV_KEY) !== "closed";
    } catch {
      return true;
    }
  });
  const [bibleOpen, setBibleOpen] = useState(true);
  const [openStories, setOpenStories] = useState<Set<string>>(() => new Set(sid ? [sid] : []));
  const toggleStory = (id: string) =>
    setOpenStories((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  // chiudendo sfuma tutto tranne la C del logo, riaprendo ricompare a barra già larga
  const fade = cx("transition-opacity duration-200 motion-reduce:transition-none", navOpen ? "opacity-100 delay-100" : "opacity-0");
  const logo = (
    <>
      C<span className={fade}>omic Studio</span>
    </>
  );

  // la barra resta come la si è lasciata, anche ricaricando
  useEffect(() => {
    try {
      localStorage.setItem(NAV_KEY, navOpen ? "open" : "closed");
    } catch {
      // senza storage si riapre aperta: va bene così
    }
  }, [navOpen]);

  // entrando in una storia si aprono le sue sezioni
  useEffect(() => {
    if (sid) setOpenStories((prev) => (prev.has(sid) ? prev : new Set(prev).add(sid)));
  }, [sid]);

  return (
    <div className="grid h-full grid-cols-[auto_1fr]">
      {/* chiusa resta solo la C del logo, che la riapre; il contenuto ha larghezza fissa, così scorre via senza andare a capo */}
      <aside
        className={cx(
          "min-h-0 overflow-hidden border-r border-zinc-200 bg-white transition-[width] duration-300 ease-in-out motion-reduce:transition-none dark:border-zinc-800 dark:bg-zinc-900",
          navOpen ? "w-60" : "w-[3.125rem]",
        )}
      >
        <div className="flex h-full w-60 flex-col gap-4 py-4">
          <div className="flex items-center justify-between px-3">
            {navOpen ? (
              <Link to="/" className={logoClass}>
                {logo}
              </Link>
            ) : (
              <button type="button" onClick={() => setNavOpen(true)} aria-label="Apri la barra laterale" title="Apri la barra laterale" className={logoClass}>
                {logo}
              </button>
            )}
            <button
              type="button"
              onClick={() => setNavOpen(false)}
              aria-label="Chiudi la barra laterale"
              title="Chiudi la barra laterale"
              inert={!navOpen}
              className={cx("flex size-7 items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200", fade)}
            >
              <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M14.5 6.5L9 12l5.5 5.5" />
              </svg>
            </button>
          </div>
          <div className={cx("flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3", fade)} inert={!navOpen}>
            {pid && project.data && (
              <div className="space-y-3">
                <NavLink
                  to={`/p/${pid}`}
                  end
                  className={({ isActive }) =>
                    cx(
                      "block truncate rounded-md px-2.5 py-1.5 text-base font-bold text-zinc-900 dark:text-white",
                      isActive ? "bg-accent-soft dark:bg-orange-950" : "hover:bg-zinc-100 dark:hover:bg-zinc-800",
                    )
                  }
                >
                  {project.data.project.name}
                </NavLink>
                {bible.data && (
                  <Collapsible
                    open={bibleOpen}
                    onToggle={() => setBibleOpen((o) => !o)}
                    label={bibleOpen ? "Chiudi la Bibbia del progetto" : "Apri la Bibbia del progetto"}
                    head={
                      <button
                        type="button"
                        onClick={() => setBibleOpen((o) => !o)}
                        className={cx(navClass({ isActive: false }), "min-w-0 flex-1 truncate text-left", sid === bible.data.bibleId && "font-medium text-zinc-900 dark:text-zinc-100")}
                      >
                        Bibbia del progetto
                      </button>
                    }
                  >
                    <div className="mt-1 mb-2 ml-3 border-l border-zinc-200 pl-2 dark:border-zinc-800">
                      {BIBLE_SECTIONS.map((it) => (
                        <NavLink key={it.id} to={`/p/${pid}/s/${bible.data.bibleId}/${it.id}`} className={navClass}>
                          {it.label}
                        </NavLink>
                      ))}
                    </div>
                  </Collapsible>
                )}
                <div>
                  <p className="px-2.5 text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">Storie</p>
                  {project.data.stories.length === 0 && <p className="px-2.5 py-1 text-xs text-zinc-400">Nessuna storia</p>}
                  {project.data.stories.map((s) => (
                    <Collapsible
                      key={s.id}
                      open={openStories.has(s.id)}
                      onToggle={() => toggleStory(s.id)}
                      label={openStories.has(s.id) ? "Chiudi la storia" : "Apri la storia"}
                      head={
                        <NavLink
                          to={`/p/${pid}/s/${s.id}/overview`}
                          title="Apri la panoramica della storia"
                          className={(a) => cx(navClass(a), "min-w-0 flex-1 truncate", !a.isActive && s.id === sid && "font-medium text-zinc-900 dark:text-zinc-100")}
                        >
                          {s.title}
                        </NavLink>
                      }
                    >
                      <div className="mt-1 mb-2 ml-3 space-y-2 border-l border-zinc-200 pl-2 dark:border-zinc-800">
                        {STORY_SECTIONS.filter((g) => g.group).map((g) => (
                          <div key={g.group}>
                            <p className="px-2.5 pt-1 text-[10px] text-zinc-400">{g.group}</p>
                            {g.items.map((it) => (
                              <NavLink key={it.id} to={`/p/${pid}/s/${s.id}/${it.id}`} className={navClass}>
                                {it.label}
                              </NavLink>
                            ))}
                          </div>
                        ))}
                      </div>
                    </Collapsible>
                  ))}
                </div>
              </div>
            )}
            <nav className="mt-auto space-y-0.5 border-t border-zinc-200 pt-3 dark:border-zinc-800">
              <NavLink to="/library" className={navClass}>
                Libreria
              </NavLink>
              <NavLink to="/import" className={navClass}>
                Importa dall'MCP
              </NavLink>
              <NavLink to="/trash" className={navClass}>
                Cestino
              </NavLink>
              <NavLink to="/settings" className={navClass}>
                Impostazioni
              </NavLink>
            </nav>
          </div>
        </div>
      </aside>
      <main className="min-h-0 min-w-0">
        <Outlet />
      </main>
      <ConfirmHost />
      <WorkHost />
    </div>
  );
}

/** Riga apribile della barra laterale: freccia che ruota e contenuto che scorre in altezza. */
function Collapsible({ open, onToggle, label, head, children }: { open: boolean; onToggle: () => void; label: string; head: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-label={label}
          title={label}
          className="flex size-6 shrink-0 items-center justify-center rounded text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
        >
          <svg viewBox="0 0 24 24" className={cx("size-3.5 transition-transform duration-200", !open && "-rotate-90")} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
        {head}
      </div>
      <div className={cx("grid transition-[grid-template-rows,opacity] duration-200 ease-out", open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")} inert={!open}>
        <div className="min-h-0 overflow-hidden">{children}</div>
      </div>
    </div>
  );
}

/**
 * Pagina di sezione: contenuto che scorre, chat fluttuante sopra in fondo.
 * Le immagini trascinate o incollate nella sezione finiscono allegate alla chat.
 */
export function SectionLayout({ title, actions, children, chat }: { title?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; chat: React.ReactNode }) {
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);
  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes("Files");

  useEffect(() => {
    if (!chat) return;
    const onPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented) return;
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (!files.length) return;
      e.preventDefault();
      attachToChat(files);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [chat]);

  return (
    <div
      className="relative h-full min-h-0"
      onDragEnter={(e) => {
        if (!chat || !hasFiles(e)) return;
        depth.current++;
        setDragging(true);
      }}
      onDragOver={(e) => {
        if (chat && hasFiles(e)) e.preventDefault();
      }}
      onDragLeave={() => {
        if (--depth.current <= 0) {
          depth.current = 0;
          setDragging(false);
        }
      }}
      onDrop={(e) => {
        if (!chat || !hasFiles(e)) return;
        e.preventDefault();
        depth.current = 0;
        setDragging(false);
        attachToChat(Array.from(e.dataTransfer.files));
      }}
    >
      <div className="h-full overflow-y-auto">
        <div className="mx-auto max-w-6xl px-6 pt-6 pb-48">
          {(title || actions) && (
            <div className="mb-6 flex flex-wrap items-center gap-3">
              {title && <h1 className="mr-auto text-2xl font-semibold tracking-tight">{title}</h1>}
              {actions}
            </div>
          )}
          {children}
        </div>
      </div>
      {dragging && (
        <div className="pointer-events-none absolute inset-3 z-30 flex items-center justify-center rounded-3xl border-2 border-dashed border-accent bg-accent-soft/80 backdrop-blur-sm dark:bg-orange-950/80">
          <p className="text-lg font-medium text-accent">Rilascia le immagini: le allego alla chat</p>
        </div>
      )}
      {chat}
    </div>
  );
}
