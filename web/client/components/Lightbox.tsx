import { useEffect } from "react";

/** Immagine a tutto schermo; si chiude con un clic o con Esc. */
export function Lightbox({ src, label, onClose }: { src: string; label: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div role="dialog" aria-label={label} onClick={onClose} className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black/80 p-6 backdrop-blur-sm">
      <img src={src} alt={label} className="max-h-[85vh] max-w-full rounded-xl object-contain shadow-2xl" />
      <p className="text-sm text-white/80">{label} · Esc per chiudere</p>
    </div>
  );
}
