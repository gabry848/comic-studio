import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from "react";

/** Primitive dell'interfaccia: pulsanti, campi, badge, stati vuoti. */

const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(" ");

type Variant = "primary" | "secondary" | "ghost" | "danger";
const VARIANT: Record<Variant, string> = {
  primary: "bg-accent text-white hover:brightness-110 disabled:opacity-50",
  secondary:
    "bg-white text-ink ring-1 ring-zinc-300 hover:bg-zinc-50 disabled:opacity-50 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-zinc-700 dark:hover:bg-zinc-800",
  ghost: "text-zinc-600 hover:bg-zinc-100 hover:text-ink disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100",
  danger: "text-red-700 ring-1 ring-red-200 hover:bg-red-50 dark:text-red-400 dark:ring-red-900 dark:hover:bg-red-950",
};

export function Button({ variant = "secondary", size = "md", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" }) {
  return (
    <button
      {...p}
      className={cx(
        "inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition disabled:cursor-not-allowed",
        size === "sm" ? "h-7 px-2.5 text-xs" : "h-9 px-3.5 text-sm",
        VARIANT[variant],
        className,
      )}
    />
  );
}

const field =
  "w-full rounded-lg bg-white px-3 py-2 text-sm ring-1 ring-zinc-300 outline-none placeholder:text-zinc-400 focus:ring-2 focus:ring-accent dark:bg-zinc-900 dark:ring-zinc-700";

export function Input(p: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cx(field, p.className)} />;
}

export function Textarea(p: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...p} className={cx(field, "resize-y", p.className)} />;
}

export function Label({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <span className="mb-1 flex items-baseline justify-between text-xs font-medium text-zinc-600 dark:text-zinc-400">
      {children}
      {hint && <span className="font-normal text-zinc-400">{hint}</span>}
    </span>
  );
}

const TONE = {
  neutral: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
  busy: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  ok: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  bad: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  accent: "bg-accent-soft text-accent dark:bg-orange-950 dark:text-orange-300",
};

export function Badge({ tone = "neutral", children }: { tone?: keyof typeof TONE; children: ReactNode }) {
  return <span className={cx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", TONE[tone])}>{children}</span>;
}

const ASSET_STATUS: Record<string, { tone: keyof typeof TONE; label: string }> = {
  none: { tone: "neutral", label: "da disegnare" },
  queued: { tone: "busy", label: "in coda" },
  generating: { tone: "busy", label: "in disegno" },
  ready: { tone: "accent", label: "da approvare" },
  approved: { tone: "ok", label: "approvato" },
  failed: { tone: "bad", label: "errore" },
};

export function AssetStatus({ status }: { status: string }) {
  const s = ASSET_STATUS[status] ?? ASSET_STATUS.none!;
  return (
    <Badge tone={s.tone}>
      {(status === "queued" || status === "generating") && <Spinner />}
      {s.label}
    </Badge>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span className={cx("inline-block size-3 animate-spin rounded-full border-2 border-current border-r-transparent", className)} aria-hidden />;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-zinc-300 p-8 text-center dark:border-zinc-700">
      <p className="font-medium">{title}</p>
      {children && <div className="mt-2 text-sm text-zinc-500">{children}</div>}
    </div>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  return <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{(error as Error).message}</p>;
}

export { cx };

/** Card tratteggiata con il "+" per aggiungere un elemento a una griglia di card. */
export function AddCard({ label, onClick, disabled, className }: { label: string; onClick: () => void; disabled?: boolean; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cx(
        "flex aspect-[4/5] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-zinc-300 text-sm text-zinc-500 transition hover:border-accent hover:text-accent disabled:opacity-50 dark:border-zinc-700",
        className,
      )}
    >
      <span className="text-3xl leading-none">+</span>
      {label}
    </button>
  );
}
