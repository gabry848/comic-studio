import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { get, type NarrativeStyle } from "../api";
import { cx } from "./ui";

/**
 * Stili narrativi proposti e le immagini delle loro card, disegnate una volta
 * sola con scripts/narrative-cards.ts e servite da client/public/narrative.
 */

export interface NarrativePreset extends Omit<NarrativeStyle, "preset"> {
  id: string;
  label: string;
  description: string;
}

export function useNarrativePresets() {
  return useQuery({ queryKey: ["narrative-presets"], queryFn: () => get<NarrativePreset[]>("/narrative-presets"), staleTime: Infinity });
}

/** Immagine di uno stile proposto; per uno stile tutto suo un retino con un pennino, o con `children` al suo posto. */
export function NarrativeArt({ id, presets, className, children }: { id?: string; presets?: NarrativePreset[]; className?: string; children?: ReactNode }) {
  if (id && presets?.some((p) => p.id === id)) return <img src={`/narrative/${id}.jpg`} alt="" className={cx("size-full object-cover", className)} />;
  return (
    <div className={cx("flex size-full items-center justify-center bg-accent-soft bg-[radial-gradient(rgb(0_0_0/0.08)_1.2px,transparent_1.7px)] bg-[size:10px_10px] text-accent dark:bg-orange-950", className)}>
      {children ?? (
        <svg viewBox="0 0 24 24" className="size-1/4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z" />
        </svg>
      )}
    </div>
  );
}
