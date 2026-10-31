import { useState } from "react";
import { storyImage, type ImageVariant } from "../api";
import { cx } from "./ui";

/** Immagine della storia servita ridotta dal server; segnaposto finché non c'è. */
export function StoryImage({ storyId, file, max = 512, alt, className, variant }: { storyId: string; file?: string; max?: number; alt: string; className?: string; variant?: ImageVariant }) {
  const [broken, setBroken] = useState(false);
  if (!file || broken) {
    return (
      <div className={cx("flex items-center justify-center bg-[repeating-linear-gradient(45deg,transparent,transparent_8px,rgb(0_0_0/0.03)_8px,rgb(0_0_0/0.03)_16px)] text-xs text-zinc-400", className)}>
        nessuna immagine
      </div>
    );
  }
  return <img src={storyImage(storyId, file, max, variant)} alt={alt} loading="lazy" onError={() => setBroken(true)} className={cx("object-contain", className)} />;
}
