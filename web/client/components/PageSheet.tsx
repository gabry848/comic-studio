import type { ReactNode } from "react";
import type { ImageVersion, Story } from "../api";
import { Badge, cx, Spinner } from "./ui";

/**
 * Una tavola del fumetto: le vignette nelle loro posizioni reali (slot in
 * pixel di tavola, qui in percentuale del formato), così la pagina si legge
 * come una pagina di fumetto. Usata da Storyboard e Produzione.
 */

export type Panel = Story["panels"][number];
export type Page = Story["pages"][number];
type Rect = Page["slots"][string];

/** Tavole della storia in ordine, anche quelle che hanno vignette ma non ancora una voce in story.pages. */
export function storyPages(s: Story): { number: number; page?: Page; panels: Panel[] }[] {
  const numbers = [...new Set([...s.pages.map((p) => p.number), ...s.panels.map((p) => p.page)])].sort((a, b) => a - b);
  return numbers.map((n) => ({
    number: n,
    page: s.pages.find((p) => p.number === n),
    panels: s.panels.filter((p) => p.page === n).sort((a, b) => a.index - b.index),
  }));
}

/** Versione finale della vignetta: quella scelta, altrimenti l'ultima disegnata. */
export function finalImage(p: Panel): ImageVersion | undefined {
  return p.versions.find((v) => v.id === p.selectedVersionId) ?? p.versions.at(-1);
}

export const panelLabel = (p: Panel) => `Tavola ${p.page} · vignetta ${p.index}`;

const TIME_LABEL: Record<Story["scenes"][number]["time"], string> = {
  dawn: "alba",
  morning: "mattina",
  midday: "mezzogiorno",
  afternoon: "pomeriggio",
  "golden-hour": "tramonto",
  evening: "sera",
  night: "notte",
};

/** "Giorno 2, sera · Cena a Boccadasse" per le scene delle vignette indicate, nell'ordine in cui compaiono. */
export function scenesLabel(s: Story, panels: Panel[]): string | undefined {
  const ids = [...new Set(panels.map((p) => p.sceneId).filter(Boolean))];
  const labels = ids.flatMap((id) => {
    const sc = s.scenes.find((x) => x.id === id);
    return sc ? [`Giorno ${sc.day}, ${TIME_LABEL[sc.time]}${sc.label ? ` · ${sc.label}` : ""}`] : [];
  });
  return labels.length ? labels.join(" → ") : undefined;
}

/** Ripiego quando la tavola non è ancora impaginata: righe da due vignette dentro i margini. */
function fallbackRect(i: number, n: number, fmt: Story["pageFormat"]): Rect {
  const rows = Math.ceil(n / 2);
  const row = Math.floor(i / 2);
  const cols = row === rows - 1 && n % 2 === 1 ? 1 : 2;
  const col = i % 2;
  const innerW = fmt.width - 2 * fmt.margin;
  const innerH = fmt.height - 2 * fmt.margin;
  const w = (innerW - (cols - 1) * fmt.gutter) / cols;
  const h = (innerH - (rows - 1) * fmt.gutter) / rows;
  return { x: fmt.margin + (cols === 1 ? 0 : col * (w + fmt.gutter)), y: fmt.margin + row * (h + fmt.gutter), w, h };
}

export function PageSheet({
  format,
  page,
  panels,
  renderPanel,
  cover,
  className,
}: {
  format: Story["pageFormat"];
  page?: Page;
  panels: Panel[];
  renderPanel: (p: Panel) => ReactNode;
  /** Al posto delle vignette (es. la tavola intera generata). */
  cover?: ReactNode;
  className?: string;
}) {
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  return (
    <div
      className={cx("relative w-full overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-zinc-200 dark:bg-zinc-100 dark:ring-zinc-700", className)}
      style={{ aspectRatio: `${format.width} / ${format.height}` }}
    >
      {cover ??
        panels.map((p, i) => {
          const r = page?.slots[p.id] ?? fallbackRect(i, panels.length, format);
          return (
            <div
              key={p.id}
              className="absolute"
              style={{ left: pct(r.x, format.width), top: pct(r.y, format.height), width: pct(r.w, format.width), height: pct(r.h, format.height) }}
            >
              {renderPanel(p)}
            </div>
          );
        })}
    </div>
  );
}

/** Segnaposto di una vignetta senza immagine: inquadratura e descrizione, come in un layout a matita. */
export function PanelSketch({ p, className }: { p: Panel; className?: string }) {
  return (
    <div className={cx("flex size-full flex-col gap-1 overflow-hidden bg-zinc-50 p-2 text-left text-zinc-500", className)}>
      <span className="text-[10px] font-semibold tracking-wide text-zinc-400 uppercase">
        {p.index}
        {p.shot && ` · ${p.shot}`}
      </span>
      <span className="line-clamp-5 text-[11px] leading-snug">{p.description}</span>
    </div>
  );
}

const PANEL_STATUS: Record<Panel["status"], { tone: "neutral" | "busy" | "ok" | "bad" | "accent"; label: string }> = {
  draft: { tone: "neutral", label: "da disegnare" },
  queued: { tone: "busy", label: "in coda" },
  generating: { tone: "busy", label: "in disegno" },
  review: { tone: "accent", label: "da approvare" },
  approved: { tone: "ok", label: "approvata" },
  failed: { tone: "bad", label: "errore" },
};

export function PanelStatus({ status }: { status: Panel["status"] }) {
  const s = PANEL_STATUS[status];
  return (
    <Badge tone={s.tone}>
      {(status === "queued" || status === "generating") && <Spinner />}
      {s.label}
    </Badge>
  );
}

const BALLOON_LABEL: Record<Panel["balloons"][number]["type"], string> = {
  speech: "",
  thought: "pensa",
  caption: "Didascalia",
  shout: "urla",
  whisper: "sussurra",
  sfx: "Suono",
};

/** Dettagli di sceneggiatura della vignetta: personaggi, luogo e testi come in un copione. */
export function PanelScript({ s, p }: { s: Story; p: Panel }) {
  const name = (id?: string) => s.characters.find((c) => c.id === id)?.name ?? id ?? "";
  const location = s.locations.find((l) => l.id === p.locationId);
  return (
    <div className="space-y-4">
      {(p.characters.length > 0 || location) && (
        <dl className="space-y-1.5 text-sm">
          {location && (
            <div className="flex gap-2">
              <dt className="w-20 shrink-0 text-zinc-400">Luogo</dt>
              <dd>{location.name}</dd>
            </div>
          )}
          {p.characters.length > 0 && (
            <div className="flex gap-2">
              <dt className="w-20 shrink-0 text-zinc-400">In scena</dt>
              <dd className="space-y-0.5">
                {p.characters.map((c) => (
                  <p key={c.characterId}>
                    <span className="font-medium">{name(c.characterId)}</span>
                    {[c.action, c.expression].filter(Boolean).length > 0 && <span className="text-zinc-500"> · {[c.action, c.expression].filter(Boolean).join(", ")}</span>}
                  </p>
                ))}
              </dd>
            </div>
          )}
        </dl>
      )}
      {p.balloons.length > 0 && (
        <div className="space-y-2 rounded-xl bg-zinc-50 p-3 font-mono text-[13px] leading-relaxed dark:bg-zinc-900">
          {p.balloons.map((b, i) => {
            const who = b.type === "caption" || b.type === "sfx" ? BALLOON_LABEL[b.type] : name(b.speakerId) || "?";
            const how = b.type !== "caption" && b.type !== "sfx" ? BALLOON_LABEL[b.type] : "";
            return (
              <p key={i}>
                <span className="font-semibold tracking-wide uppercase">{who}</span>
                {how && <span className="text-zinc-400"> ({how})</span>}
                <br />
                <span className={cx(b.type === "caption" && "italic", b.type === "sfx" && "font-bold")}>{b.text}</span>
              </p>
            );
          })}
        </div>
      )}
    </div>
  );
}
