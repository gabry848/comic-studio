import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { get, type SpendBucket, type SpendingReport } from "../api";
import { cardClass } from "./section";
import { cx, ErrorNote } from "./ui";

/**
 * Dashboard della spesa: immagini (registro del core) e chat (risposte dei
 * modelli, sub-agent compresi), per giorno, progetto e modello. Il filtro
 * del progetto vale per tutto quello che c'è sotto.
 */

export const usd = (n: number) => (n > 0 && n < 0.01 ? "<$0.01" : `$${n.toFixed(2)}`);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const dayLabel = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("it-IT", { day: "numeric", month: "short" });

const select =
  "rounded-lg bg-white px-3 py-1.5 text-sm ring-1 ring-zinc-300 outline-none focus:ring-2 focus:ring-accent dark:bg-zinc-900 dark:ring-zinc-700";

export function SpendingDashboard() {
  const [projectId, setProjectId] = useState("");
  const [days, setDays] = useState(30);
  const report = useQuery({
    queryKey: ["spending", projectId, days],
    queryFn: () => get<SpendingReport>(`/spending?days=${days}${projectId ? `&projectId=${encodeURIComponent(projectId)}` : ""}`),
    placeholderData: (prev) => prev,
    refetchInterval: 30_000,
  });
  const r = report.data;

  return (
    <div className="viz @container space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className={select} aria-label="Progetto">
          <option value="">Tutti i progetti</option>
          {r?.projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.deleted ? " (nel cestino)" : ""}
            </option>
          ))}
        </select>
        <div className="flex rounded-lg p-0.5 ring-1 ring-zinc-300 dark:ring-zinc-700" role="group" aria-label="Periodo del grafico">
          {[30, 90].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              aria-pressed={days === d}
              className={cx("rounded-md px-2.5 py-1 text-sm", days === d ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "text-zinc-600 hover:text-ink dark:text-zinc-400")}
            >
              {d} giorni
            </button>
          ))}
        </div>
        {report.isFetching && <span className="text-xs text-zinc-400">aggiorno…</span>}
      </div>

      <ErrorNote error={report.error} />
      {!r ? (
        !report.error && <p className="text-sm text-zinc-500">Carico…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-4">
            <Tile label="Oggi" b={r.totals.today} />
            <Tile label="Ultimi 7 giorni" b={r.totals.week} />
            <Tile label="Questo mese" b={r.totals.month} />
            <Tile label="Dall'inizio" b={r.totals.all} sub={r.firstAt ? `dal ${new Date(r.firstAt).toLocaleDateString("it-IT")}` : undefined} />
          </div>

          <section className={cx(cardClass, "p-5")}>
            <div className="mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <h3 className="mr-auto text-sm font-semibold">Spesa al giorno</h3>
              <span className="text-xs text-zinc-500">
                media {usd(r.totals.perDay)} al giorno negli ultimi {r.days} giorni · totale {usd(r.totals.window.usd)}
              </span>
            </div>
            <DailyChart daily={r.daily} />
          </section>

          <div className="grid gap-4 @3xl:grid-cols-2">
            {!projectId && (
              <section className={cx(cardClass, "p-5")}>
                <h3 className="mb-3 text-sm font-semibold">Per progetto</h3>
                {r.byProject.length === 0 ? (
                  <p className="text-sm text-zinc-400">Ancora nessuna spesa.</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-[11px] tracking-wide text-zinc-400 uppercase">
                        <th className="pb-2 font-medium">Progetto</th>
                        <th className="pb-2 text-right font-medium">Immagini</th>
                        <th className="pb-2 text-right font-medium">Chat</th>
                        <th className="pb-2 text-right font-medium">Totale</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.byProject.map((p) => (
                        <tr key={p.id} className="border-t border-zinc-100 dark:border-zinc-800">
                          <td className="py-1.5 pr-2">
                            <button type="button" onClick={() => setProjectId(p.id)} className="text-left hover:text-accent hover:underline" title="Mostra solo questo progetto">
                              {p.name}
                            </button>
                            {p.deleted && <span className="ml-1 text-xs text-zinc-400">(nel cestino)</span>}
                            <span className="block text-[11px] text-zinc-400">{plural(p.imageCount, "immagine", "immagini")} · {plural(p.chatCalls, "risposta", "risposte")}</span>
                          </td>
                          <td className="py-1.5 text-right tabular-nums text-zinc-500">{usd(p.images)}</td>
                          <td className="py-1.5 text-right tabular-nums text-zinc-500">{usd(p.chat)}</td>
                          <td className="py-1.5 text-right font-medium tabular-nums">{usd(p.usd)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>
            )}
            <section className={cx(cardClass, "p-5")}>
              <h3 className="mb-3 text-sm font-semibold">Per modello</h3>
              {r.byModel.length === 0 ? (
                <p className="text-sm text-zinc-400">Ancora nessuna spesa.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[11px] tracking-wide text-zinc-400 uppercase">
                      <th className="pb-2 font-medium">Modello</th>
                      <th className="pb-2 text-right font-medium">Usi</th>
                      <th className="pb-2 text-right font-medium">Spesa</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.byModel.map((m) => (
                      <tr key={`${m.kind}:${m.model}`} className="border-t border-zinc-100 dark:border-zinc-800">
                        <td className="py-1.5 pr-2">
                          <span className="mr-1.5 inline-block size-2 rounded-full align-middle" style={{ background: m.kind === "image" ? "var(--series-1)" : "var(--series-2)" }} aria-hidden />
                          <span className="font-mono text-xs">{m.model}</span>
                          <span className="ml-1.5 text-[11px] text-zinc-400">{m.kind === "image" ? "immagini" : "chat"}</span>
                        </td>
                        <td className="py-1.5 text-right tabular-nums text-zinc-500">{m.count}</td>
                        <td className="py-1.5 text-right font-medium tabular-nums">{usd(m.usd)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

function Tile({ label, b, sub }: { label: string; b: SpendBucket; sub?: string }) {
  return (
    <div className={cx(cardClass, "px-4 py-3")}>
      <p className="text-[11px] tracking-wide text-zinc-400 uppercase">{label}</p>
      <p className="mt-0.5 text-2xl font-semibold tabular-nums">{usd(b.usd)}</p>
      <p className="mt-1 text-[11px] text-zinc-500">
        immagini {usd(b.images)} · chat {usd(b.chat)}
      </p>
      <p className="text-[11px] text-zinc-400">{sub ?? `${plural(b.imageCount, "immagine", "immagini")}, ${plural(b.chatCalls, "risposta", "risposte")}`}</p>
    </div>
  );
}

/** Tetto "pulito" dell'asse: 1, 2, 2.5 o 5 per una potenza di dieci. */
function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v)!;
}

/** Colonne impilate per giorno: immagini in basso, chat sopra; tooltip al passaggio, tabella su richiesta. */
function DailyChart({ daily }: { daily: SpendingReport["daily"] }) {
  const [hover, setHover] = useState<number>();
  const [asTable, setAsTable] = useState(false);
  // il disegno usa la larghezza vera del riquadro: il testo resta della sua misura
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(720);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [asTable]);
  const H = 200;
  const left = 44;
  const bottom = 22;
  const top = 8;
  const plotW = W - left - 8;
  const plotH = H - top - bottom;
  const max = niceMax(Math.max(...daily.map((d) => d.images + d.chat)));
  const ticks = [0, max / 2, max];
  const slot = plotW / daily.length;
  const barW = Math.min(24, Math.max(3, slot * 0.62));
  const y = (v: number) => top + plotH - (v / max) * plotH;
  const fmt = (v: number) => (max < 1 ? `$${v.toFixed(2)}` : `$${Number(v.toFixed(1))}`);
  // etichette dei giorni: una ogni ~90px
  const step = Math.max(1, Math.ceil(daily.length / Math.max(2, Math.floor(plotW / 90))));
  const h = hover !== undefined ? daily[hover] : undefined;
  const tipX = left + slot * (hover ?? 0) + slot / 2;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-4 text-xs text-zinc-600 dark:text-zinc-400">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: "var(--series-1)" }} aria-hidden />
          Immagini
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: "var(--series-2)" }} aria-hidden />
          Chat
        </span>
        <button type="button" onClick={() => setAsTable((t) => !t)} className="ml-auto text-zinc-500 underline-offset-2 hover:text-ink hover:underline dark:hover:text-zinc-200">
          {asTable ? "Mostra il grafico" : "Mostra come tabella"}
        </button>
      </div>
      {asTable ? (
        <div className="max-h-72 overflow-y-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] tracking-wide text-zinc-400 uppercase">
                <th className="pb-2 font-medium">Giorno</th>
                <th className="pb-2 text-right font-medium">Immagini</th>
                <th className="pb-2 text-right font-medium">Chat</th>
                <th className="pb-2 text-right font-medium">Totale</th>
              </tr>
            </thead>
            <tbody>
              {[...daily].reverse().map((d) => (
                <tr key={d.date} className="border-t border-zinc-100 tabular-nums dark:border-zinc-800">
                  <td className="py-1">{dayLabel(d.date)}</td>
                  <td className="py-1 text-right text-zinc-500">{usd(d.images)}</td>
                  <td className="py-1 text-right text-zinc-500">{usd(d.chat)}</td>
                  <td className="py-1 text-right font-medium">{usd(d.images + d.chat)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={box} className="relative">
          <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label="Spesa al giorno, immagini e chat" onMouseLeave={() => setHover(undefined)}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={left} x2={W - 8} y1={y(t)} y2={y(t)} stroke="var(--grid)" strokeWidth={1} />
                <text x={left - 6} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--muted)">
                  {fmt(t)}
                </text>
              </g>
            ))}
            {daily.map((d, i) => {
              const cx0 = left + slot * i + slot / 2;
              const x = cx0 - barW / 2;
              const imgTop = y(d.images);
              const total = d.images + d.chat;
              const chatTop = y(total);
              const gap = d.images > 0 && d.chat > 0 ? 2 : 0;
              return (
                <g key={d.date} opacity={hover === undefined || hover === i ? 1 : 0.45}>
                  {d.images > 0 && (d.chat > 0 ? <rect x={x} y={imgTop} width={barW} height={y(0) - imgTop} fill="var(--series-1)" /> : <Column x={x} top={imgTop} base={y(0)} w={barW} fill="var(--series-1)" />)}
                  {d.chat > 0 && <Column x={x} top={chatTop} base={imgTop - gap} w={barW} fill="var(--series-2)" />}
                  {i % step === (daily.length - 1) % step && (
                    <text x={cx0} y={H - 6} textAnchor="middle" fontSize={11} fill="var(--muted)">
                      {dayLabel(d.date)}
                    </text>
                  )}
                  {/* bersaglio del passaggio: tutta la fascia del giorno */}
                  <rect x={left + slot * i} y={top} width={slot} height={plotH} fill="transparent" onMouseEnter={() => setHover(i)} />
                </g>
              );
            })}
          </svg>
          {h && (
            <div
              className={cx(
                "pointer-events-none absolute top-0 z-10 w-40 rounded-lg bg-white px-3 py-2 text-xs shadow-lg ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-700",
                // vicino ai bordi il riquadro si appoggia dal lato interno, così non esce dal grafico
                tipX / W > 0.75 ? "-translate-x-[calc(100%+8px)]" : tipX / W < 0.25 ? "translate-x-2" : "-translate-x-1/2",
              )}
              style={{ left: `${((tipX / W) * 100).toFixed(2)}%` }}
            >
              <p className="mb-1 font-medium">{dayLabel(h.date)}</p>
              <p className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
                <span className="size-2 rounded-sm" style={{ background: "var(--series-1)" }} aria-hidden />
                Immagini <span className="ml-auto tabular-nums">{usd(h.images)}</span>
              </p>
              <p className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
                <span className="size-2 rounded-sm" style={{ background: "var(--series-2)" }} aria-hidden />
                Chat <span className="ml-auto tabular-nums">{usd(h.chat)}</span>
              </p>
              <p className="mt-1 flex border-t border-zinc-100 pt-1 font-medium dark:border-zinc-800">
                Totale <span className="ml-auto tabular-nums">{usd(h.images + h.chat)}</span>
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Colonna con l'estremità in alto arrotondata (4px) e la base dritta. */
function Column({ x, top, base, w, fill }: { x: number; top: number; base: number; w: number; fill: string }) {
  const h = base - top;
  if (h <= 0) return null;
  const r = Math.min(4, w / 2, h);
  return <path d={`M${x},${base} V${top + r} Q${x},${top} ${x + r},${top} H${x + w - r} Q${x + w},${top} ${x + w},${top + r} V${base} Z`} fill={fill} />;
}
