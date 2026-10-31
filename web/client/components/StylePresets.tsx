import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { api, get, type Style } from "../api";
import { cx, ErrorNote } from "./ui";

/** Preset di stile grafico e le loro anteprime, disegnate qui (niente immagini generate). */

export interface StylePreset {
  id: string;
  label: string;
  description: string;
}

export function useStylePresets() {
  return useQuery({ queryKey: ["style-presets"], queryFn: () => get<StylePreset[]>("/style-presets"), staleTime: Infinity });
}

// La stessa scena (un faro sul mare) nei vari stili, viewBox 160×200.
const LIGHTHOUSE = {
  tower: "62,134 70,72 86,72 94,134",
  stripes: ["67.4,93 88.6,93 89.9,104 66.1,104", "64.5,116 91.5,116 92.8,127 63.2,127"],
  beam: "70,62 0,30 0,78",
};

function sceneComic(): string {
  const ink = `stroke="#111" stroke-width="2.4" stroke-linejoin="round"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 200">
<defs><pattern id="d" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.3" fill="#e08a1e" opacity=".5"/></pattern></defs>
<rect width="160" height="200" fill="#ffd36e"/><rect width="160" height="150" fill="url(#d)"/>
<circle cx="122" cy="44" r="18" fill="#fff3bf" ${ink}/>
<polygon points="${LIGHTHOUSE.beam}" fill="#fffbe0" ${ink}/>
<path d="M0 146 L44 126 L80 130 L104 150 L0 150Z" fill="#8a5a33" ${ink}/>
<polygon points="${LIGHTHOUSE.tower}" fill="#fff" ${ink}/>
${LIGHTHOUSE.stripes.map((p) => `<polygon points="${p}" fill="#d7263d" ${ink}/>`).join("")}
<rect x="68" y="60" width="20" height="12" fill="#ffe14d" ${ink}/><polygon points="65,60 78,47 91,60" fill="#d7263d" ${ink}/>
<rect y="150" width="160" height="50" fill="#2d7dd2" ${ink}/>
<path d="M10 166 q8 -6 16 0 M48 178 q8 -6 16 0 M96 164 q8 -6 16 0 M124 184 q8 -6 16 0" fill="none" stroke="#111" stroke-width="2" stroke-linecap="round"/>
<path d="M30 40 q5 -5 10 0 q5 -5 10 0" fill="none" stroke="#111" stroke-width="2" stroke-linecap="round"/>
</svg>`;
}

function sceneRealistic(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 200">
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b2a4e"/><stop offset=".55" stop-color="#8f5a7a"/><stop offset="1" stop-color="#f4a259"/></linearGradient>
<radialGradient id="sun"><stop offset="0" stop-color="#fff6d8"/><stop offset=".35" stop-color="#ffd27a" stop-opacity=".9"/><stop offset="1" stop-color="#ffb35c" stop-opacity="0"/></radialGradient>
<linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d98a5b"/><stop offset=".12" stop-color="#3b4f72"/><stop offset="1" stop-color="#0f1a2e"/></linearGradient>
<linearGradient id="tw" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#9aa3ad"/><stop offset=".45" stop-color="#f3efe8"/><stop offset="1" stop-color="#6d7681"/></linearGradient>
<linearGradient id="st" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6e1a22"/><stop offset=".45" stop-color="#b8323d"/><stop offset="1" stop-color="#4f1218"/></linearGradient>
<linearGradient id="beam" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#fff3c4" stop-opacity=".8"/><stop offset="1" stop-color="#fff3c4" stop-opacity="0"/></linearGradient>
<linearGradient id="rock" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a3b33"/><stop offset="1" stop-color="#1e1814"/></linearGradient>
<filter id="b"><feGaussianBlur stdDeviation="1.2"/></filter>
</defs>
<rect width="160" height="200" fill="url(#sky)"/>
<circle cx="118" cy="146" r="46" fill="url(#sun)"/>
<rect y="146" width="160" height="54" fill="url(#sea)"/>
<path d="M60 152 h70 M70 160 h50 M84 168 h26" stroke="#ffd9a0" stroke-opacity=".5" stroke-width="1.2" filter="url(#b)"/>
<polygon points="${LIGHTHOUSE.beam}" fill="url(#beam)" filter="url(#b)"/>
<path d="M0 144 Q30 122 52 126 T104 148 L104 150 L0 150Z" fill="url(#rock)"/>
<polygon points="${LIGHTHOUSE.tower}" fill="url(#tw)"/>
${LIGHTHOUSE.stripes.map((p) => `<polygon points="${p}" fill="url(#st)"/>`).join("")}
<rect x="68" y="60" width="20" height="12" fill="#ffe9a8"/><circle cx="78" cy="66" r="9" fill="#fff3c4" opacity=".55" filter="url(#b)"/>
<polygon points="65,60 78,48 91,60" fill="#3a2a2a"/>
</svg>`;
}

function sceneCartoon(): string {
  // un attributo ripetuto rende l'SVG non valido: lo spessore si passa qui
  const ink = (width = 4.5) => `stroke="#222" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 200">
<rect width="160" height="200" fill="#5fd3ff"/>
<circle cx="120" cy="46" r="19" fill="#ffd400" ${ink()}/>
<circle cx="113" cy="43" r="2.4" fill="#222"/><circle cx="127" cy="43" r="2.4" fill="#222"/>
<path d="M112 51 q8 7 16 0" fill="none" ${ink(3)}/>
<path d="M18 52 q10 -12 22 -4 q10 -8 18 4 q8 10 -6 12 h-28 q-14 -2 -6 -12z" fill="#fff" ${ink(3.5)}/>
<path d="M-4 150 Q24 118 54 124 Q84 128 104 150Z" fill="#7ed957" ${ink()}/>
<path d="M62 134 L70 72 Q78 66 86 72 L94 134Z" fill="#fff" ${ink()}/>
${LIGHTHOUSE.stripes.map((p) => `<polygon points="${p}" fill="#ff3b5c" ${ink(3.5)}/>`).join("")}
<rect x="67" y="58" width="22" height="14" rx="4" fill="#ffd400" ${ink()}/><path d="M64 59 Q78 40 92 59Z" fill="#ff3b5c" ${ink()}/>
<rect y="150" width="160" height="50" fill="#1e90ff" ${ink()}/>
<path d="M4 170 q9 -9 18 0 q9 -9 18 0 M84 182 q9 -9 18 0 q9 -9 18 0" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>
</svg>`;
}

const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** Pixel art: la scena realistica rimpicciolita, con pochi colori, poi ingrandita senza sfumare. */
function PixelArt({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      const canvas = ref.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx) return;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      try {
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
        for (let i = 0; i < data.data.length; i += 4) for (let k = 0; k < 3; k++) data.data[i + k] = Math.round(data.data[i + k]! / 42.5) * 42.5;
        ctx.putImageData(data, 0, 0);
      } catch {
        // canvas non leggibile in questo browser: resta la versione rimpicciolita, senza riduzione dei colori
      }
    };
    img.src = svgUrl(sceneRealistic());
  }, []);
  return <canvas ref={ref} width={56} height={70} className={cx("[image-rendering:pixelated]", className)} />;
}

const SCENES: Record<string, () => string> = { comic: sceneComic, realistic: sceneRealistic, cartoon: sceneCartoon, pixel: sceneRealistic };

/** SVG dell'anteprima di un preset (la pixel art parte da quella realistica). */
export const presetSvg = (id: string): string | undefined => SCENES[id]?.();

/** Anteprima di un preset; per gli stili senza preset un retino neutro. */
export function PresetArt({ id, className }: { id?: string; className?: string }) {
  if (id === "pixel") return <PixelArt className={cx("size-full", className)} />;
  const svg = id ? presetSvg(id) : undefined;
  if (!svg) return <div className={cx("size-full bg-zinc-100 bg-[radial-gradient(rgb(0_0_0/0.12)_1.2px,transparent_1.7px)] bg-[size:10px_10px] dark:bg-zinc-800", className)} />;
  return <img src={svgUrl(svg)} alt="" className={cx("size-full object-cover", className)} />;
}

/**
 * Griglia dei preset: un clic imposta lo stile della storia. Se ci sono
 * personaggi già disegnati chiede conferma, perché restano nello stile vecchio.
 */
export function PresetPicker({ storyId, current, drawnCharacters, compact, onApplied }: { storyId: string; current?: Style; drawnCharacters: number; compact?: boolean; onApplied?: (presetId: string) => void }) {
  const qc = useQueryClient();
  const presets = useStylePresets();
  const apply = useMutation({
    mutationFn: (id: string) => api<Style>("POST", `/stories/${storyId}/style/preset`, { presetId: id }),
    onSuccess: (_s, id) => {
      void qc.invalidateQueries({ queryKey: ["story", storyId] });
      onApplied?.(id);
    },
  });
  const choose = (p: StylePreset) => {
    if (current?.preset === p.id) return;
    if (current && drawnCharacters > 0 && !confirm(`Passare allo stile «${p.label}»? I personaggi già disegnati restano nello stile di prima finché non li ridisegni.`)) return;
    apply.mutate(p.id);
  };

  return (
    <div>
      <div className={cx("grid gap-4", compact ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2 md:grid-cols-4")}>
        {presets.data?.map((p) => {
          const active = current?.preset === p.id;
          return (
            <button key={p.id} type="button" disabled={apply.isPending} onClick={() => choose(p)} className="group text-left disabled:opacity-60">
              <div
                className={cx(
                  "relative overflow-hidden rounded-2xl ring-1 transition",
                  compact ? "aspect-[4/3]" : "aspect-[4/5]",
                  active ? "ring-2 ring-accent" : "ring-zinc-200 group-hover:ring-2 group-hover:ring-accent dark:ring-zinc-800",
                )}
              >
                <PresetArt id={p.id} />
                {active && <span className="absolute top-2 left-2 rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-white shadow-sm">in uso</span>}
                {apply.isPending && apply.variables === p.id && <span className="absolute inset-0 animate-pulse bg-white/40 dark:bg-black/40" />}
              </div>
              <p className="mt-2 font-medium">{p.label}</p>
              {!compact && <p className="text-xs leading-relaxed text-zinc-500">{p.description}</p>}
            </button>
          );
        })}
      </div>
      <div className="mt-3">
        <ErrorNote error={apply.error ?? presets.error} />
      </div>
    </div>
  );
}
