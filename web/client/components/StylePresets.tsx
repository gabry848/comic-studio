import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { api, get, type Style } from "../api";
import { askConfirm } from "./ConfirmDialog";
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

function sceneManga(): string {
  const ink = (width = 1.6) => `stroke="#111" stroke-width="${width}" stroke-linejoin="round"`;
  const speed = Array.from({ length: 18 }, (_, i) => {
    const a = (i / 18) * Math.PI * 2;
    return `M${(78 + Math.cos(a) * 40).toFixed(1)} ${(66 + Math.sin(a) * 40).toFixed(1)} L${(78 + Math.cos(a) * 140).toFixed(1)} ${(66 + Math.sin(a) * 140).toFixed(1)}`;
  }).join(" ");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 200">
<defs><pattern id="t" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".9" fill="#111"/></pattern>
<pattern id="t2" width="3" height="3" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r="1.1" fill="#111"/></pattern></defs>
<rect width="160" height="200" fill="#fff"/>
<rect width="160" height="150" fill="url(#t)" opacity=".55"/>
<path d="${speed}" stroke="#111" stroke-width=".8" opacity=".7"/>
<polygon points="${LIGHTHOUSE.beam}" fill="#fff" ${ink()}/>
<path d="M0 146 L44 126 L80 130 L104 150 L0 150Z" fill="url(#t2)" ${ink()}/>
<polygon points="${LIGHTHOUSE.tower}" fill="#fff" ${ink(2)}/>
${LIGHTHOUSE.stripes.map((p) => `<polygon points="${p}" fill="#111" ${ink()}/>`).join("")}
<rect x="68" y="60" width="20" height="12" fill="#fff" ${ink(2)}/><polygon points="65,60 78,47 91,60" fill="#111" ${ink()}/>
<rect y="150" width="160" height="50" fill="#111"/>
<path d="M6 162 q10 -5 20 0 M40 174 q12 -6 24 0 M92 160 q10 -5 20 0 M116 182 q12 -6 24 0 M14 190 q8 -4 16 0" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>
</svg>`;
}

function sceneNoir(): string {
  const rain = Array.from({ length: 34 }, (_, i) => {
    const x = (i * 47) % 170;
    const y = (i * 71) % 200;
    return `M${x} ${y} l-5 13`;
  }).join(" ");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 200">
<rect width="160" height="200" fill="#0b0b0d"/>
<circle cx="122" cy="44" r="16" fill="#e9e6dc"/><circle cx="128" cy="40" r="14" fill="#0b0b0d"/>
<polygon points="${LIGHTHOUSE.beam}" fill="#f2efe4" opacity=".92"/>
<path d="M0 146 L44 126 L80 130 L104 150 L0 150Z" fill="#000"/>
<polygon points="${LIGHTHOUSE.tower}" fill="#000"/>
<polygon points="62,134 70,72 74,72 68,134" fill="#e9e6dc" opacity=".85"/>
${LIGHTHOUSE.stripes.map((p) => `<polygon points="${p}" fill="#c1121f"/>`).join("")}
<rect x="68" y="60" width="20" height="12" fill="#fff8d6"/><polygon points="65,60 78,47 91,60" fill="#000"/>
<rect y="150" width="160" height="50" fill="#000"/>
<path d="M58 156 h60 M68 164 h40 M80 172 h18" stroke="#f2efe4" stroke-width="1.4" opacity=".8"/>
<path d="${rain}" stroke="#9aa0a6" stroke-width=".7" opacity=".55"/>
</svg>`;
}

function sceneWatercolor(): string {
  const line = `fill="none" stroke="#5b4636" stroke-width=".9" stroke-linejoin="round" opacity=".75"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 200">
<defs>
<filter id="w" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="3" seed="4"/><feDisplacementMap in="SourceGraphic" scale="7"/><feGaussianBlur stdDeviation=".9"/></filter>
<filter id="p"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="2"/><feColorMatrix values="0 0 0 0 .55 0 0 0 0 .48 0 0 0 0 .38 0 0 0 .13 0"/></filter>
</defs>
<rect width="160" height="200" fill="#f8f2e4"/>
<g filter="url(#w)">
<path d="M-6 -6 H166 V120 Q80 100 -6 124Z" fill="#9cc3d9" opacity=".55"/>
<path d="M-6 70 Q60 60 166 84 V150 H-6Z" fill="#f2c4a0" opacity=".45"/>
<circle cx="122" cy="46" r="17" fill="#f6d07a" opacity=".7"/>
<polygon points="${LIGHTHOUSE.beam}" fill="#fff6cf" opacity=".7"/>
<path d="M-4 147 L44 127 L80 131 L106 151 L-4 151Z" fill="#a9876a" opacity=".7"/>
<polygon points="${LIGHTHOUSE.tower}" fill="#fbf7ee" opacity=".95"/>
${LIGHTHOUSE.stripes.map((p) => `<polygon points="${p}" fill="#d9655b" opacity=".7"/>`).join("")}
<rect x="68" y="60" width="20" height="12" fill="#f6d07a" opacity=".8"/><polygon points="65,60 78,47 91,60" fill="#b5524a" opacity=".7"/>
<rect x="-6" y="149" width="172" height="57" fill="#4f8fb5" opacity=".6"/>
<path d="M-6 172 Q80 160 166 178 V206 H-6Z" fill="#2f6a91" opacity=".45"/>
</g>
<polygon points="${LIGHTHOUSE.tower}" ${line}/><polygon points="65,60 78,47 91,60" ${line}/><rect x="68" y="60" width="20" height="12" ${line}/>
<path d="M0 146 L44 126 L80 130 L104 150" ${line}/>
<rect width="160" height="200" filter="url(#p)"/>
</svg>`;
}

function sceneLigneClaire(): string {
  const ink = `stroke="#1a1a1a" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 200">
<rect width="160" height="200" fill="#a8d8f0"/>
<path d="M14 40 q4 -9 13 -5 q5 -8 14 -2 q9 0 7 8 h-34z" fill="#fff" ${ink}/>
<path d="M100 26 q3 -7 10 -4 q4 -6 11 -1 q7 0 5 6 h-26z" fill="#fff" ${ink}/>
<circle cx="130" cy="62" r="11" fill="#ffe066" ${ink}/>
<polygon points="${LIGHTHOUSE.beam}" fill="#fff7c2" ${ink}/>
<path d="M0 146 L44 126 L80 130 L104 150 L0 150Z" fill="#c9a26b" ${ink}/>
<path d="M14 140 l6 -3 M34 136 l8 -2 M60 135 l6 2" ${ink}/>
<polygon points="${LIGHTHOUSE.tower}" fill="#fdfaf2" ${ink}/>
${LIGHTHOUSE.stripes.map((p) => `<polygon points="${p}" fill="#e63946" ${ink}/>`).join("")}
<rect x="68" y="60" width="20" height="12" fill="#ffe066" ${ink}/><path d="M73 60 v12 M83 60 v12" ${ink}/><polygon points="65,60 78,47 91,60" fill="#2a6f97" ${ink}/>
<rect y="150" width="160" height="50" fill="#3a86c8" ${ink}/>
<path d="M12 166 h14 M50 178 h18 M100 162 h16 M126 186 h14 M24 192 h12" ${ink}/>
<path d="M120 112 l6 -4 l6 4 M136 102 l5 -3 l5 3" fill="none" ${ink}/>
</svg>`;
}

function sceneVintage(): string {
  const ink = `fill="none" stroke="#1c1712" stroke-width="2.2" stroke-linejoin="round"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 200">
<defs>
<pattern id="r" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(15)"><circle cx="2.5" cy="2.5" r="1.5" fill="#d1495b"/></pattern>
<pattern id="c" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(75)"><circle cx="2.5" cy="2.5" r="1.7" fill="#3d8eb9"/></pattern>
<pattern id="y" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.4" fill="#e8b931"/></pattern>
<filter id="age"><feTurbulence type="fractalNoise" baseFrequency=".6" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 .45 0 0 0 0 .32 0 0 0 0 .15 0 0 0 .22 0"/></filter>
</defs>
<rect width="160" height="200" fill="#efdcb0"/>
<g transform="translate(1.8 1.2)" opacity=".85">
<rect width="160" height="150" fill="url(#c)" opacity=".75"/>
<circle cx="122" cy="44" r="18" fill="url(#y)"/>
<polygon points="${LIGHTHOUSE.beam}" fill="url(#y)" opacity=".8"/>
<path d="M0 146 L44 126 L80 130 L104 150 L0 150Z" fill="#9c6b3c" opacity=".8"/>
${LIGHTHOUSE.stripes.map((p) => `<polygon points="${p}" fill="url(#r)"/>`).join("")}
<polygon points="65,60 78,47 91,60" fill="url(#r)"/><rect x="68" y="60" width="20" height="12" fill="url(#y)"/>
<rect y="150" width="160" height="50" fill="url(#c)"/>
</g>
<circle cx="122" cy="44" r="18" ${ink}/>
<polygon points="${LIGHTHOUSE.beam}" ${ink}/>
<path d="M0 146 L44 126 L80 130 L104 150" ${ink}/>
<polygon points="${LIGHTHOUSE.tower}" ${ink}/>
${LIGHTHOUSE.stripes.map((p) => `<polygon points="${p}" ${ink}/>`).join("")}
<rect x="68" y="60" width="20" height="12" ${ink}/><polygon points="65,60 78,47 91,60" ${ink}/>
<path d="M0 150 H160 M10 168 q8 -6 16 0 M52 180 q8 -6 16 0 M98 166 q8 -6 16 0 M126 186 q8 -6 16 0" ${ink}/>
<rect width="160" height="200" filter="url(#age)"/>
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

const SCENES: Record<string, () => string> = {
  comic: sceneComic,
  realistic: sceneRealistic,
  cartoon: sceneCartoon,
  pixel: sceneRealistic,
  manga: sceneManga,
  noir: sceneNoir,
  watercolor: sceneWatercolor,
  "ligne-claire": sceneLigneClaire,
  vintage: sceneVintage,
};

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
  const choose = async (p: StylePreset) => {
    if (current?.preset === p.id) return;
    if (current && drawnCharacters > 0 && !(await askConfirm({ title: `Passare allo stile «${p.label}»?`, message: "I personaggi già disegnati restano nello stile di prima finché non li ridisegni.", confirmLabel: "Cambia stile" }))) return;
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
