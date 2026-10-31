import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useParams } from "react-router";
import { get, type Project, type StorySummary } from "../api";
import { attachToChat, useLiveEvents } from "../events";
import { BIBLE_SECTIONS, useProjectBible } from "./BibleBar";
import { ConfirmHost } from "./ConfirmDialog";
import { cx } from "./ui";

/** Layout: barra laterale (progetto → storie → sezioni) e area principale. */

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

  return (
    <div className="grid h-full grid-cols-[15rem_1fr]">
      <aside className="flex min-h-0 flex-col gap-4 overflow-y-auto border-r border-zinc-200 bg-white px-3 py-4 dark:border-zinc-800 dark:bg-zinc-900">
        <Link to="/" className="px-2 font-display text-2xl tracking-wide text-accent">
          Comic Studio
        </Link>
        <nav className="space-y-0.5">
          <NavLink to="/" end className={navClass}>
            Progetti
          </NavLink>
        </nav>
        {pid && project.data && (
          <div className="space-y-3">
            <div>
              <p className="px-2.5 text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">Progetto</p>
              <NavLink to={`/p/${pid}`} end className={navClass}>
                {project.data.project.name}
              </NavLink>
            </div>
            {bible.data && (
              <div>
                <p className="px-2.5 text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">Bibbia del progetto</p>
                {BIBLE_SECTIONS.map((it) => (
                  <NavLink key={it.id} to={`/p/${pid}/s/${bible.data.bibleId}/${it.id}`} className={navClass}>
                    {it.label}
                  </NavLink>
                ))}
              </div>
            )}
            <div>
              <p className="px-2.5 text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">Storie</p>
              {project.data.stories.length === 0 && <p className="px-2.5 py-1 text-xs text-zinc-400">Nessuna storia</p>}
              {project.data.stories.map((s) => (
                <div key={s.id}>
                  <NavLink to={`/p/${pid}/s/${s.id}/overview`} className={() => navClass({ isActive: s.id === sid })}>
                    {s.title}
                  </NavLink>
                  {s.id === sid && (
                    <div className="mt-1 mb-2 ml-2 space-y-2 border-l border-zinc-200 pl-2 dark:border-zinc-800">
                      {STORY_SECTIONS.map((g) => (
                        <div key={g.group}>
                          {g.group && <p className="px-2.5 pt-1 text-[10px] text-zinc-400">{g.group}</p>}
                          {g.items.map((it) => (
                            <NavLink key={it.id} to={`/p/${pid}/s/${s.id}/${it.id}`} className={navClass}>
                              {it.label}
                            </NavLink>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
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
          <NavLink to="/settings" className={navClass}>
            Impostazioni
          </NavLink>
        </nav>
      </aside>
      <main className="min-h-0 min-w-0">
        <Outlet />
      </main>
      <ConfirmHost />
    </div>
  );
}

/**
 * Pagina di sezione: contenuto che scorre, chat fluttuante sopra in fondo.
 * Le immagini trascinate o incollate nella sezione finiscono allegate alla chat.
 */
export function SectionLayout({ title, actions, children, chat }: { title: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; chat: React.ReactNode }) {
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
          <div className="mb-6 flex flex-wrap items-center gap-3">
            <h1 className="mr-auto text-2xl font-semibold tracking-tight">{title}</h1>
            {actions}
          </div>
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
