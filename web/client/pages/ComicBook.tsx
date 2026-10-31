import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { storyImage } from "../api";
import { Icon, ICON, useStory } from "../components/section";
import { cx, ErrorNote } from "../components/ui";
import { readerLeaves, type Leaf } from "./Reader";

/**
 * Sottosezione di Lettura ed export: l'albo aperto a tutto schermo, a doppia
 * pagina come un fumetto vero. La copertina sta da sola, poi le tavole a coppie;
 * un clic sulla pagina nel verso di lettura gira il foglio, l'altra torna indietro.
 * Le immagini si caricano tutte prima di sfogliare, così il giro è immediato.
 */

/** Lato di grandezza delle immagini: uno solo, così ogni tavola si scarica una volta. */
const IMAGE_MAX = 1600;
const TURN_MS = 650;
/** Pagine pronte prima di aprire l'albo (copertina e prima doppia); le altre arrivano dietro. */
const READY_AFTER = 3;

/** Una doppia pagina, già nell'ordine in cui si vede da sinistra a destra. */
interface Spread {
  left?: Leaf;
  right?: Leaf;
}

/** Un foglio che si sta girando, dalla doppia `from` alla `to`, incernierato al dorso. */
interface Turn {
  from: number;
  to: number;
  side: "left" | "right";
}

/**
 * Copertina da sola sul lato da cui si apre l'albo, poi tavole a coppie;
 * un'ultima tavola dispari resta sul retro del foglio, come in un libro.
 */
function buildSpreads(leaves: Leaf[], rtl: boolean): Spread[] {
  const groups: Leaf[][] = [];
  const hasCover = leaves[0]?.key === "cover";
  if (hasCover) groups.push([leaves[0]!]);
  const rest = hasCover ? leaves.slice(1) : leaves;
  for (let i = 0; i < rest.length; i += 2) groups.push(rest.slice(i, i + 2));
  return groups.map((g, n) => {
    if (g.length === 2) return rtl ? { left: g[1], right: g[0] } : { left: g[0], right: g[1] };
    const opening = hasCover && n === 0;
    // lato "avanti" = destra in un albo occidentale, sinistra in un manga
    return opening !== rtl ? { right: g[0] } : { left: g[0] };
  });
}

/** Scarica e decodifica le pagine in ordine di lettura; tiene vive le immagini decodificate. */
function usePreload(urls: string[], ratioIndex: number) {
  const [loaded, setLoaded] = useState(0);
  const [ratio, setRatio] = useState<number>();
  const keep = useRef<HTMLImageElement[]>([]);
  const key = urls.join("|");

  useEffect(() => {
    let cancelled = false;
    let next = 0;
    let done = 0;
    setLoaded(0);
    keep.current = [];
    const worker = async () => {
      while (!cancelled && next < urls.length) {
        const n = next++;
        const img = new Image();
        img.src = urls[n]!;
        keep.current[n] = img;
        await img.decode().catch(() => undefined);
        if (cancelled) return;
        // proporzioni della pagina dalla prima tavola (la copertina può essere diversa)
        if (n === ratioIndex) setRatio(img.naturalWidth ? img.naturalHeight / img.naturalWidth : 1.5);
        setLoaded(++done);
      }
    };
    void Promise.all([worker(), worker(), worker(), worker()]);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { loaded, ratio };
}

/** Grandezza dell'area di lettura, per far stare l'albo intero senza scorrere. */
function useBoxSize() {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, size] as const;
}

export function ComicBookPage() {
  const { pid, sid } = useParams() as { pid: string; sid: string };
  const navigate = useNavigate();
  const story = useStory(sid);
  const back = `/p/${pid}/s/${sid}/reader`;
  const s = story.data?.story;

  return (
    <div className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-zinc-950 text-zinc-100 select-none">
      <header className="flex shrink-0 items-center gap-3 px-4 py-3">
        <Link to={back} className="flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-zinc-400 hover:bg-white/10 hover:text-white">
          <Icon d={ICON.chevron} className="size-4 rotate-90" /> Lettura ed export
        </Link>
        <p className="min-w-0 truncate font-display text-xl tracking-wide text-accent">{s?.title}</p>
        <FullscreenButton />
      </header>
      {!s ? (
        <div className="flex flex-1 items-center justify-center text-sm text-zinc-400">{story.error ? <ErrorNote error={story.error} /> : "Apro l'albo…"}</div>
      ) : (
        <Book storyId={sid} leaves={readerLeaves(s)} rtl={s.readingDirection === "rtl"} onClose={() => navigate(back)} />
      )}
    </div>
  );
}

function Book({ storyId, leaves, rtl, onClose }: { storyId: string; leaves: Leaf[]; rtl: boolean; onClose: () => void }) {
  const spreads = buildSpreads(leaves, rtl);
  const { loaded, ratio } = usePreload(
    leaves.map((l) => storyImage(storyId, l.file, IMAGE_MAX, undefined, l.version)),
    leaves[0]?.key === "cover" && leaves.length > 1 ? 1 : 0,
  );
  const [index, setIndex] = useState(0);
  const [turn, setTurn] = useState<Turn>();
  const [landed, setLanded] = useState<Turn>();
  const [stageRef, stage] = useBoxSize();
  const leafRef = useRef<HTMLDivElement>(null);
  const i = Math.min(index, spreads.length - 1);

  const go = (delta: number) => {
    const to = Math.max(0, Math.min(spreads.length - 1, i + delta));
    if (to === i) return;
    setIndex(to);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setTurn(undefined);
    // il foglio sta sul lato da cui si va avanti (destra), o da cui si torna (sinistra); il manga è speculare
    setTurn({ from: i, to, side: to > i !== rtl ? "right" : "left" });
  };
  const forward = () => go(1);
  const backward = () => go(-1);

  // gira il foglio intorno al dorso; un nuovo giro interrompe quello in corso
  useLayoutEffect(() => {
    const el = leafRef.current;
    if (!turn || !el) return;
    const anim = el.animate([{ transform: "rotateY(0deg)" }, { transform: `rotateY(${turn.side === "right" ? -180 : 180}deg)` }], {
      duration: TURN_MS,
      easing: "cubic-bezier(0.45, 0.05, 0.35, 1)",
      fill: "forwards",
    });
    // a fine giro il foglio resta fermo sopra la doppia d'arrivo finché questa non è dipinta, poi sparisce
    anim.onfinish = () => {
      setLanded(turn);
      requestAnimationFrame(() => requestAnimationFrame(() => setTurn((t) => (t === turn ? undefined : t))));
    };
    return () => anim.cancel();
  }, [turn]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return;
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") go(rtl ? -1 : 1);
      else if (e.key === "ArrowLeft") go(rtl ? 1 : -1);
      else if (e.key === " " || e.key === "PageDown") go(1);
      else if (e.key === "PageUp") go(-1);
      else if (e.key === "Home") go(-spreads.length);
      else if (e.key === "End") go(spreads.length);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const ready = ratio !== undefined && loaded >= Math.min(READY_AFTER, leaves.length);
  if (!ready) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-zinc-400">
        <p>Preparo l'albo…</p>
        <div className="h-1 w-48 overflow-hidden rounded-full bg-white/10">
          <div className="h-full bg-accent transition-all" style={{ width: `${(loaded / Math.max(1, leaves.length)) * 100}%` }} />
        </div>
      </div>
    );
  }

  // pagina più grande che sta nell'area, due affiancate
  const pageW = Math.max(0, Math.min(stage.w / 2, stage.h / ratio));
  const pageH = pageW * ratio;
  const cur = spreads[i]!;
  const from = turn ? spreads[turn.from]! : cur;
  const to = turn ? spreads[turn.to]! : cur;
  // sotto il foglio che gira: metà della doppia di partenza, metà di quella d'arrivo
  const below: Spread = !turn || landed === turn ? cur : turn.side === "right" ? { left: from.left, right: to.right } : { left: to.left, right: from.right };
  const front = turn && (turn.side === "right" ? from.right : from.left);
  const backFace = turn && (turn.side === "right" ? to.left : to.right);
  const labels = [cur.left, cur.right].filter(Boolean).map((l) => l!.label);
  const atStart = i === 0;
  const atEnd = i === spreads.length - 1;

  return (
    <>
      <div ref={stageRef} className="relative min-h-0 flex-1 px-6">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" style={{ width: pageW * 2, height: pageH, perspective: pageW * 4 }}>
          <PageSlot storyId={storyId} leaf={below.left} side="left" onClick={rtl ? forward : backward} disabled={rtl ? atEnd : atStart} />
          <PageSlot storyId={storyId} leaf={below.right} side="right" onClick={rtl ? backward : forward} disabled={rtl ? atStart : atEnd} />
          {turn && (
            <div
              key={`${turn.from}-${turn.to}`}
              ref={leafRef}
              className="pointer-events-none absolute top-0 h-full w-1/2"
              style={{ [turn.side]: 0, transformOrigin: turn.side === "right" ? "left center" : "right center", transformStyle: "preserve-3d" }}
            >
              <Face storyId={storyId} leaf={front} spine={turn.side === "right" ? "left" : "right"} />
              <Face storyId={storyId} leaf={backFace} spine={turn.side === "right" ? "right" : "left"} flipped />
            </div>
          )}
        </div>
      </div>

      <footer className="flex shrink-0 items-center justify-center gap-4 px-4 py-3">
        <NavButton label={rtl ? "Pagina successiva" : "Pagina precedente"} disabled={rtl ? atEnd : atStart} onClick={rtl ? forward : backward} pointLeft />
        <div className="w-56 text-center">
          <p className="truncate text-sm text-zinc-200">{labels.join(" · ")}</p>
          <p className="text-xs text-zinc-500">
            {i + 1} di {spreads.length}
            {loaded < leaves.length && ` · carico ${loaded}/${leaves.length}`}
          </p>
        </div>
        <NavButton label={rtl ? "Pagina precedente" : "Pagina successiva"} disabled={rtl ? atStart : atEnd} onClick={rtl ? backward : forward} />
      </footer>
    </>
  );
}

/** Metà dell'albo aperto: un clic sopra gira il foglio da quel lato. */
function PageSlot({ storyId, leaf, side, onClick, disabled }: { storyId: string; leaf?: Leaf; side: "left" | "right"; onClick: () => void; disabled: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={leaf ? leaf.label : side === "left" ? "Pagina a sinistra" : "Pagina a destra"}
      className={cx("group absolute top-0 h-full w-1/2 outline-none enabled:cursor-pointer disabled:cursor-default", side === "left" ? "left-0" : "right-0")}
    >
      {leaf && <PageImage storyId={storyId} leaf={leaf} spine={side === "left" ? "right" : "left"} />}
      {leaf && (
        <span
          className={cx(
            "pointer-events-none absolute inset-y-0 w-1/4 opacity-0 transition group-enabled:group-hover:opacity-100",
            side === "left" ? "left-0 bg-gradient-to-r from-black/25 to-transparent" : "right-0 bg-gradient-to-l from-black/25 to-transparent",
          )}
        />
      )}
    </button>
  );
}

/** Una faccia del foglio che gira; il retro è ruotato di mezzo giro. */
function Face({ storyId, leaf, spine, flipped }: { storyId: string; leaf?: Leaf; spine: "left" | "right"; flipped?: boolean }) {
  return (
    <div className="absolute inset-0 bg-white shadow-2xl" style={{ backfaceVisibility: "hidden", transform: flipped ? "rotateY(180deg)" : undefined }}>
      {leaf && <PageImage storyId={storyId} leaf={leaf} spine={spine} />}
    </div>
  );
}

/**
 * Pagina con l'ombra del dorso sul suo bordo interno: l'ombra fa parte della pagina,
 * così c'è già mentre il foglio gira. La copertina, che sta da sola, non ce l'ha.
 */
function PageImage({ storyId, leaf, spine }: { storyId: string; leaf: Leaf; spine: "left" | "right" }) {
  return (
    <>
      <img src={storyImage(storyId, leaf.file, IMAGE_MAX, undefined, leaf.version)} alt={leaf.label} draggable={false} decoding="sync" className="size-full bg-white object-contain" />
      {leaf.key !== "cover" && (
        <span
          className={cx(
            "pointer-events-none absolute inset-y-0 w-8 from-black/28 via-black/18 via-10% to-transparent",
            spine === "left" ? "left-0 bg-gradient-to-r" : "right-0 bg-gradient-to-l",
          )}
        />
      )}
    </>
  );
}

function NavButton({ label, disabled, onClick, pointLeft }: { label: string; disabled: boolean; onClick: () => void; pointLeft?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-zinc-200 transition hover:bg-white/20 hover:text-accent disabled:opacity-30"
    >
      <Icon d={ICON.chevron} className={cx("size-5", pointLeft ? "rotate-90" : "-rotate-90")} />
    </button>
  );
}

function FullscreenButton() {
  const [full, setFull] = useState(Boolean(document.fullscreenElement));
  useEffect(() => {
    const on = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  if (!document.fullscreenEnabled) return null;
  return (
    <button
      type="button"
      onClick={() => (full ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined)}
      className="ml-auto rounded-lg px-2.5 py-1 text-sm text-zinc-400 hover:bg-white/10 hover:text-white"
    >
      {full ? "Esci da schermo intero" : "Schermo intero"}
    </button>
  );
}
