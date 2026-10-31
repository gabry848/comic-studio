import { useEffect, useRef, useState } from "react";
import { cx } from "./ui";

/**
 * Conferme dentro il sito al posto di window.confirm: askConfirm apre il
 * dialogo e risponde true/false; ConfirmHost (montato una volta nella Shell)
 * lo disegna. Esc o clic fuori = annulla, Invio = conferma.
 */

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** azione che toglie qualcosa (eliminare, sostituire): pulsante rosso */
  danger?: boolean;
}

interface Request extends ConfirmOptions {
  resolve: (ok: boolean) => void;
}

let show: ((r: Request) => void) | undefined;

export function askConfirm(opts: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    if (!show) return resolve(window.confirm([opts.title, opts.message].filter(Boolean).join("\n\n")));
    show({ ...opts, resolve });
  });
}

export function ConfirmHost() {
  const [req, setReq] = useState<Request>();
  const okRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    show = (r) =>
      setReq((prev) => {
        prev?.resolve(false);
        return r;
      });
    return () => {
      show = undefined;
    };
  }, []);

  const close = (ok: boolean) => {
    req?.resolve(ok);
    setReq(undefined);
  };

  useEffect(() => {
    if (!req) return;
    okRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close(false);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [req]);

  if (!req) return null;
  return (
    <div onClick={() => close(false)} className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-700"
      >
        <p id="confirm-title" className="text-base font-semibold leading-snug">
          {req.title}
        </p>
        {req.message && <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">{req.message}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={() => close(false)} className="rounded-lg px-3.5 py-2 text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800">
            {req.cancelLabel ?? "Annulla"}
          </button>
          <button
            ref={okRef}
            type="button"
            onClick={() => close(true)}
            className={cx("rounded-lg px-3.5 py-2 text-sm font-medium text-white transition hover:brightness-110", req.danger ? "bg-red-600" : "bg-accent")}
          >
            {req.confirmLabel ?? "Conferma"}
          </button>
        </div>
      </div>
    </div>
  );
}
