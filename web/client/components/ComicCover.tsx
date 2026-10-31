import type { Cover } from "../api";
import { StoryImage } from "./StoryImage";
import { cx } from "./ui";

/**
 * Copertina: l'immagine disegnata o caricata (image = URL, o una Cover con
 * cover = true) sempre intera, mai ritagliata: le copertine sono 2:3 come le
 * card, e una caricata con altre proporzioni resta intera su fondo scuro.
 * Senza copertina: a vignette, fino a tre personaggi dentro il bordo nero del fumetto. Senza personaggi: retino e iniziale del titolo.
 */
export function ComicCover({
  covers = [],
  image,
  title,
  badge,
  drawing,
  className,
}: {
  covers?: Cover[];
  image?: string;
  title: string;
  badge?: string;
  drawing?: boolean;
  className?: string;
}) {
  const shown = covers.slice(0, 3);
  const real = covers.find((c) => c.cover);
  return (
    <div className={cx("relative overflow-hidden bg-ink", className)}>
      {image ? (
        <img src={image} alt="" loading="lazy" className="size-full object-contain" />
      ) : real ? (
        <StoryImage storyId={real.storyId} file={real.file} max={800} alt="" className="size-full object-contain" />
      ) : shown.length === 0 ? (
        <div className="flex size-full items-center justify-center bg-accent-soft bg-[radial-gradient(color-mix(in_oklch,var(--color-accent)_35%,transparent)_1.2px,transparent_1.7px)] bg-[size:10px_10px] dark:bg-orange-950">
          <span className="font-display text-7xl text-accent drop-shadow-[3px_3px_0_var(--color-ink)]">{title.trim().charAt(0).toUpperCase() || "?"}</span>
        </div>
      ) : (
        <div className={cx("grid size-full gap-1 p-1", shown.length === 3 ? "grid-cols-2 grid-rows-2" : "grid-rows-1", shown.length === 2 && "grid-cols-2")}>
          {shown.map((c, i) => (
            <StoryImage
              key={`${c.storyId}/${c.file}`}
              storyId={c.storyId}
              file={c.file}
              max={600}
              variant={c.figure ? "figure" : undefined}
              alt=""
              className={cx("size-full min-h-0 rounded-[3px] bg-zinc-100 object-cover object-top", shown.length === 3 && i === 0 && "row-span-2")}
            />
          ))}
        </div>
      )}
      {drawing && (
        <span className="absolute right-2 bottom-2 animate-pulse rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-white shadow-sm">copertina in disegno…</span>
      )}
      {badge && (
        <span className="absolute bottom-2 left-2 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-medium text-ink shadow-sm dark:bg-zinc-900/90 dark:text-zinc-100">{badge}</span>
      )}
    </div>
  );
}
