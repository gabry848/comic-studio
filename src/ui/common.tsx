import { useCallTool } from "mcp-use/react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { ViewStory } from "../snapshot.js";

/** Componenti e hook condivisi dai widget di Comic Studio. */

export type { ViewStory };

/** Riprova una chiamata: alcuni host caricano l'elenco dei tool dopo il primo render. */
export async function withRetry<T>(fn: () => Promise<T>, tries = 5): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 400 * (i + 1)));
    }
  }
  throw last;
}
export type ViewPanel = ViewStory["pages"][number]["panels"][number];

/** Carica la Bibbia compatta e, se `poll` è vero, la riaggiorna periodicamente. */
export function useStory(storyId: string | undefined, poll: (s: ViewStory) => boolean = () => false) {
  const snapshot = useCallTool("ui_snapshot");
  const [story, setStory] = useState<ViewStory | undefined>();
  const [error, setError] = useState<string | undefined>();
  const pollRef = useRef(poll);
  pollRef.current = poll;
  const callRef = useRef(snapshot.callTool);
  callRef.current = snapshot.callTool;

  const refresh = useCallback(async () => {
    if (!storyId) return;
    try {
      const res = await withRetry(() => callRef.current({ storyId }));
      setStory(res.structuredContent.story as unknown as ViewStory);
      setError(undefined);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [storyId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!story || !pollRef.current(story)) return;
    const t = setTimeout(() => void refresh(), 2500);
    return () => clearTimeout(t);
  }, [story, refresh]);

  return { story, error, refresh };
}

/**
 * Clic dell'utente in un widget: passa da ui_action, che lo studio tratta come
 * una modifica fatta a mano (niente sessione di lavoro da aprire).
 */
export function useAction(tool: string) {
  const action = useCallTool("ui_action");
  return { isPending: action.isPending, callTool: (args: Record<string, unknown>) => action.callTool({ tool, args }) };
}

const imageCache = new Map<string, string>();

/** Immagine della storia caricata tramite ui_image (data URL, con cache). */
export function StoryImage(props: {
  storyId: string;
  file: string | null | undefined;
  maxSide?: number;
  className?: string;
  alt?: string;
  onClick?: () => void;
  /** cambia quando il file viene riscritto (es. tavola ricomposta) */
  version?: string | null;
}) {
  const { storyId, file, maxSide = 512 } = props;
  const img = useCallTool("ui_image");
  const key = file ? `${storyId}|${file}|${maxSide}|${props.version ?? ""}` : "";
  const [src, setSrc] = useState<string | undefined>(key ? imageCache.get(key) : undefined);
  const callRef = useRef(img.callTool);
  callRef.current = img.callTool;

  useEffect(() => {
    if (!file) {
      setSrc(undefined);
      return;
    }
    const cached = imageCache.get(key);
    if (cached) {
      setSrc(cached);
      return;
    }
    let alive = true;
    withRetry(() => callRef.current({ storyId, file, maxSide }))
      .then((r) => {
        const url = r.structuredContent.dataUrl;
        imageCache.set(key, url);
        if (alive) setSrc(url);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [key, file, storyId, maxSide]);

  if (!file) return null;
  if (!src) return <div className={`${props.className ?? ""} animate-pulse bg-stone-200 dark:bg-stone-800`} />;
  return (
    <img
      src={src}
      alt={props.alt ?? ""}
      className={`${props.className ?? ""} ${props.onClick ? "cursor-zoom-in" : ""}`}
      onClick={props.onClick}
    />
  );
}

const STATUS: Record<string, { label: string; cls: string }> = {
  none: { label: "da fare", cls: "bg-stone-200 text-stone-700 dark:bg-stone-700 dark:text-stone-200" },
  draft: { label: "bozza", cls: "bg-stone-200 text-stone-700 dark:bg-stone-700 dark:text-stone-200" },
  queued: { label: "in coda", cls: "bg-sky-100 text-sky-800 dark:bg-sky-900 dark:text-sky-100" },
  generating: { label: "in generazione", cls: "bg-amber-200 text-amber-900 animate-pulse dark:bg-amber-700 dark:text-amber-50" },
  ready: { label: "da scegliere", cls: "bg-violet-100 text-violet-800 dark:bg-violet-900 dark:text-violet-100" },
  review: { label: "da rivedere", cls: "bg-violet-100 text-violet-800 dark:bg-violet-900 dark:text-violet-100" },
  approved: { label: "approvata", cls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-100" },
  failed: { label: "errore", cls: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-100" },
};

export function StatusBadge({ status }: { status: string }) {
  const s = STATUS[status] ?? { label: status, cls: "bg-stone-200 text-stone-700" };
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${s.cls}`}>{s.label}</span>;
}

export function Button(props: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  variant?: "primary" | "ghost" | "danger";
  small?: boolean;
  title?: string;
}) {
  const variant = props.variant ?? "ghost";
  const base = `inline-flex items-center justify-center gap-1.5 rounded-lg border-2 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${props.small ? "px-2.5 py-1 text-xs" : "px-3.5 py-1.5 text-sm"}`;
  const cls =
    variant === "primary"
      ? "border-stone-900 bg-yellow-300 text-stone-900 hover:bg-yellow-200 dark:border-yellow-300"
      : variant === "danger"
        ? "border-red-700 bg-transparent text-red-700 hover:bg-red-50 dark:text-red-300 dark:border-red-400 dark:hover:bg-red-950"
        : "border-stone-900 bg-white text-stone-900 hover:bg-stone-100 dark:border-stone-400 dark:bg-stone-900 dark:text-stone-100 dark:hover:bg-stone-800";
  return (
    <button type="button" title={props.title} className={`${base} ${cls}`} disabled={props.disabled} onClick={props.onClick}>
      {props.children}
    </button>
  );
}

export function Shell(props: { title: string; kicker: string; right?: ReactNode; children: ReactNode }) {
  return (
    <div className="comic-shell rounded-2xl border-2 border-stone-900 bg-[#fbf7ef] p-4 text-stone-900 dark:border-stone-500 dark:bg-stone-950 dark:text-stone-100">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-bold tracking-[0.18em] text-stone-500 uppercase dark:text-stone-400">{props.kicker}</div>
          <h1 className="comic-title m-0 truncate text-2xl leading-tight">{props.title}</h1>
        </div>
        {props.right}
      </div>
      {props.children}
    </div>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <div className="flex min-h-[160px] items-center justify-center gap-2 text-sm text-stone-500">
      <span className="inline-block h-3 w-3 animate-ping rounded-full bg-yellow-400" />
      {label}
    </div>
  );
}

export function ErrorBox({ message }: { message: string }) {
  return (
    <div role="alert" className="rounded-lg border-2 border-red-700 bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">
      {message}
    </div>
  );
}

/** Ingrandimento di un'immagine a schermo. */
export function Lightbox(props: { storyId: string; file: string | null; onClose: () => void; caption?: string }) {
  if (!props.file) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-2 bg-black/85 p-4"
      onClick={props.onClose}
      role="dialog"
    >
      <StoryImage storyId={props.storyId} file={props.file} maxSide={1600} className="max-h-[85vh] max-w-full rounded object-contain" />
      {props.caption && <div className="max-w-xl text-center text-sm text-white/80">{props.caption}</div>}
    </div>
  );
}
