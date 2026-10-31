import fs from "node:fs";
import path from "node:path";
import opentype from "opentype.js";
import { getConfig } from "./config.js";
import type { Anchor, Balloon, Panel, Rect, Story } from "./schemas.js";

/**
 * Lettering via codice: le nuvolette sono disegnate in SVG con il testo
 * convertito in tracciati (font Comic Neue / Bangers inclusi nel progetto),
 * così il risultato è identico su ogni macchina e sempre leggibile.
 */

type Font = opentype.Font;
let fonts: { dialogue: Font; sfx: Font } | undefined;

function loadFonts() {
  if (!fonts) {
    const dir = getConfig().fontsDir;
    const load = (f: string) => {
      const buf = fs.readFileSync(path.join(dir, f));
      return opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
    };
    fonts = { dialogue: load("ComicNeue-Bold.ttf"), sfx: load("Bangers-Regular.ttf") };
  }
  return fonts;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Larghezza del testo glifo per glifo (con kerning), senza shaping OpenType. */
export function measure(font: Font, text: string, size: number): number {
  const scale = size / font.unitsPerEm;
  let w = 0;
  let prev: opentype.Glyph | undefined;
  for (const ch of Array.from(text)) {
    const g = font.charToGlyph(ch);
    if (prev) w += font.getKerningValue(prev, g) * scale;
    w += (g.advanceWidth ?? 0) * scale;
    prev = g;
  }
  return w;
}

/** Serializza i comandi del tracciato (toPathData di opentype.js 2.0 può produrre NaN). */
function pathToD(p: opentype.Path): string {
  const r = (v: number | undefined) => (Number.isFinite(v) ? (Math.round((v as number) * 10) / 10).toString() : "0");
  let d = "";
  for (const c of p.commands as Array<Record<string, number | string>>) {
    const n = (k: string) => r(c[k] as number);
    switch (c.type) {
      case "M":
        d += `M${n("x")} ${n("y")}`;
        break;
      case "L":
        d += `L${n("x")} ${n("y")}`;
        break;
      case "Q":
        d += `Q${n("x1")} ${n("y1")} ${n("x")} ${n("y")}`;
        break;
      case "C":
        d += `C${n("x1")} ${n("y1")} ${n("x2")} ${n("y2")} ${n("x")} ${n("y")}`;
        break;
      case "Z":
        d += "Z";
        break;
    }
  }
  return d;
}

function linePath(font: Font, text: string, x: number, y: number, size: number): string {
  const scale = size / font.unitsPerEm;
  let d = "";
  let cx = x;
  let prev: opentype.Glyph | undefined;
  for (const ch of Array.from(text)) {
    const g = font.charToGlyph(ch);
    if (prev) cx += font.getKerningValue(prev, g) * scale;
    d += pathToD(g.getPath(cx, y, size));
    cx += (g.advanceWidth ?? 0) * scale;
    prev = g;
  }
  return d;
}

/** Testo centrato come tracciato SVG (per titoli e copertine). */
export function centeredTextPath(kind: "dialogue" | "sfx", text: string, size: number, cx: number, baselineY: number): { d: string; width: number } {
  const font = loadFonts()[kind];
  const width = measure(font, text, size);
  return { d: linePath(font, text, cx - width / 2, baselineY, size), width };
}

export function fontFor(kind: "dialogue" | "sfx"): Font {
  return loadFonts()[kind];
}

function overlap(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function wrapText(font: Font, text: string, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const para of text.split(/\n/)) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = "";
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (measure(font, test, size) > maxWidth && line) {
        lines.push(line);
        line = w;
      } else line = test;
    }
    if (line) lines.push(line);
  }
  return lines.length ? lines : [""];
}

function textBlockPath(font: Font, lines: string[], size: number, cx: number, cy: number, lineH: number): string {
  const total = lines.length * lineH;
  let d = "";
  lines.forEach((line, i) => {
    const w = measure(font, line, size);
    const baseline = cy - total / 2 + lineH * i + size * 0.82 + (lineH - size) / 2;
    d += linePath(font, line, cx - w / 2, baseline, size);
  });
  return d;
}

const ANCHOR_POS: Record<Anchor, [number, number]> = {
  "top-left": [0, 0],
  top: [0.5, 0],
  "top-right": [1, 0],
  left: [0, 0.5],
  center: [0.5, 0.5],
  right: [1, 0.5],
  "bottom-left": [0, 1],
  bottom: [0.5, 1],
  "bottom-right": [1, 1],
};

const DEFAULT_ORDER: Anchor[] = ["top-left", "top-right", "top", "bottom-left", "bottom-right", "left", "right"];

function speakerPoint(panel: Panel, b: Balloon, slot: Rect): { x: number; y: number } | undefined {
  if (b.tail) return { x: slot.x + b.tail.x * slot.w, y: slot.y + b.tail.y * slot.h };
  if (!b.speakerId) return undefined;
  const pc = panel.characters.find((c) => c.characterId === b.speakerId);
  if (!pc) return { x: slot.x + slot.w * 0.5, y: slot.y + slot.h * 0.62 };
  const fx = pc.position === "left" ? 0.27 : pc.position === "right" ? 0.73 : 0.5;
  const fy = pc.position === "background" ? 0.5 : 0.6;
  return { x: slot.x + fx * slot.w, y: slot.y + fy * slot.h };
}

function ellipsePath(cx: number, cy: number, rx: number, ry: number): string {
  return `M${cx - rx},${cy} a${rx},${ry} 0 1,0 ${rx * 2},0 a${rx},${ry} 0 1,0 ${-rx * 2},0 Z`;
}

function spikyPath(cx: number, cy: number, rx: number, ry: number, spikes = 18): string {
  const pts: string[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const a = (Math.PI * i) / spikes;
    const k = i % 2 === 0 ? 1.18 : 0.92;
    pts.push(`${(cx + Math.cos(a) * rx * k).toFixed(1)},${(cy + Math.sin(a) * ry * k).toFixed(1)}`);
  }
  return `M${pts.join(" L")} Z`;
}

function cloudPath(cx: number, cy: number, rx: number, ry: number): string {
  const bumps = 11;
  let d = "";
  for (let i = 0; i < bumps; i++) {
    const a = (2 * Math.PI * i) / bumps;
    const bx = cx + Math.cos(a) * rx * 0.86;
    const by = cy + Math.sin(a) * ry * 0.86;
    const r = Math.min(rx, ry) * 0.42;
    d += ellipsePath(bx, by, r, r * 0.85);
  }
  return d + ellipsePath(cx, cy, rx * 0.9, ry * 0.9);
}

function tailPath(cx: number, cy: number, rx: number, ry: number, target: { x: number; y: number }): string | undefined {
  const dx = target.x - cx;
  const dy = target.y - cy;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return undefined;
  const ux = dx / dist;
  const uy = dy / dist;
  // distanza dal centro al bordo dell'ellisse lungo la direzione
  const edge = 1 / Math.sqrt((ux * ux) / (rx * rx) + (uy * uy) / (ry * ry));
  if (dist <= edge + 6) return undefined;
  const len = Math.min(dist - edge - 6, Math.max(40, Math.min(rx, ry) * 1.1));
  const tipX = cx + ux * (edge + len);
  const tipY = cy + uy * (edge + len);
  const baseHalf = Math.max(12, Math.min(rx, ry) * 0.28);
  const px = -uy * baseHalf;
  const py = ux * baseHalf;
  const bx = cx + ux * edge * 0.75;
  const by = cy + uy * edge * 0.75;
  return `M${(bx + px).toFixed(1)},${(by + py).toFixed(1)} Q${(bx + ux * len * 0.5 + px * 0.2).toFixed(1)},${(by + uy * len * 0.5 + py * 0.2).toFixed(1)} ${tipX.toFixed(1)},${tipY.toFixed(1)} L${(bx - px).toFixed(1)},${(by - py).toFixed(1)} Z`;
}

export interface LetterOptions {
  uppercase?: boolean;
  scale?: number;
}

/** Restituisce gli elementi SVG del lettering di una vignetta (coordinate di tavola). */
export function letterPanel(story: Story, panel: Panel, slot: Rect, opts: LetterOptions = {}): string {
  const { dialogue, sfx } = loadFonts();
  const uppercase = opts.uppercase ?? true;
  const scale = opts.scale ?? 1;
  const placed: Box[] = [];
  const pieces: string[] = [];
  const margin = Math.max(10, Math.min(slot.w, slot.h) * 0.035);
  const usedAnchors = new Set<Anchor>();
  let autoIdx = 0;

  panel.balloons.forEach((b) => {
    const text = uppercase && b.type !== "sfx" ? b.text.toLocaleUpperCase("it-IT") : b.text;
    if (!text.trim()) return;
    const isSfx = b.type === "sfx";
    const isCaption = b.type === "caption";
    const font = isSfx ? sfx : dialogue;
    // corpo uniforme in tutta la tavola, proporzionato alla larghezza pagina
    let size = (isSfx ? Math.max(56, Math.min(slot.w, slot.h) * 0.13) : story.pageFormat.width * 0.0185) * scale;
    if (b.type === "whisper") size *= 0.9;
    const limitW = isCaption ? slot.w * 0.62 : Math.min(slot.w * 0.62, story.pageFormat.width * 0.3 * scale);
    // larghezza "bilanciata": blocco di testo circa 2,4 volte più largo che alto
    const balancedW = (s: number) => {
      const oneLine = measure(font, text, s);
      const ratio = isCaption ? 7 : 2.4;
      const nLines = Math.max(1, Math.round(Math.sqrt(oneLine / (ratio * s * 1.18))));
      return Math.min(limitW, Math.max(s * 5, (oneLine / nLines) * 1.08));
    };
    let lines = wrapText(font, text, size, isSfx ? limitW : balancedW(size));
    // se il testo è troppo alto per la vignetta, riduciamo il corpo
    while (!isSfx && lines.length * size * 1.18 > slot.h * 0.42 && size > 16) {
      size -= 2;
      lines = wrapText(font, text, size, balancedW(size));
    }
    const lineH = size * 1.18;
    const textW = Math.max(...lines.map((l) => measure(font, l, size)));
    const textH = lines.length * lineH;
    const pad = size * 0.55;
    let w: number;
    let h: number;
    if (isCaption) {
      w = textW + pad * 2;
      h = textH + pad * 1.4;
    } else if (isSfx) {
      w = textW + 10;
      h = textH;
    } else {
      w = (textW / 2) * 1.32 * 2 + pad * 2;
      h = (textH / 2) * 1.42 * 2 + pad * 1.6;
    }

    // posizione
    let cx: number;
    let cy: number;
    if (b.x !== undefined && b.y !== undefined) {
      cx = slot.x + b.x * slot.w;
      cy = slot.y + b.y * slot.h;
    } else {
      let anchor = b.anchor;
      if (!anchor) {
        if (isCaption) anchor = "top-left";
        else if (isSfx) anchor = "center";
        else if (autoIdx === 0 && panel.freeSpace && !usedAnchors.has(panel.freeSpace)) anchor = panel.freeSpace;
        else anchor = DEFAULT_ORDER.find((a) => !usedAnchors.has(a)) ?? "top";
        autoIdx++;
      }
      usedAnchors.add(anchor);
      const [fx, fy] = ANCHOR_POS[anchor];
      const inset = isCaption ? 0 : margin;
      cx = slot.x + inset + w / 2 + fx * (slot.w - w - 2 * inset);
      cy = slot.y + inset + h / 2 + fy * (slot.h - h - 2 * inset);
    }
    // evita sovrapposizioni spostando verso il basso (o l'alto se non c'è spazio)
    let box: Box = { x: cx - w / 2, y: cy - h / 2, w, h };
    for (let guard = 0; guard < 12 && placed.some((p) => overlap(p, box)); guard++) {
      const hit = placed.find((p) => overlap(p, box))!;
      const down = hit.y + hit.h + 8 - box.y;
      if (box.y + down + h <= slot.y + slot.h - 4) box = { ...box, y: box.y + down };
      else box = { ...box, x: box.x + w * 0.5 > slot.x + slot.w - w ? slot.x + 4 : box.x + w * 0.5 };
    }
    box.x = Math.min(Math.max(box.x, slot.x + (isCaption ? 0 : 4)), slot.x + slot.w - w - (isCaption ? 0 : 4));
    box.y = Math.min(Math.max(box.y, slot.y + (isCaption ? 0 : 4)), slot.y + slot.h - h - (isCaption ? 0 : 4));
    placed.push(box);
    cx = box.x + w / 2;
    cy = box.y + h / 2;
    const rx = w / 2;
    const ry = h / 2;
    const textD = textBlockPath(font, lines, size, cx, cy, lineH);
    const stroke = Math.max(2.5, size * 0.11);

    if (isCaption) {
      pieces.push(
        `<rect x="${box.x.toFixed(1)}" y="${box.y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="#fff4c2" stroke="#111" stroke-width="${stroke}"/>`,
        `<path d="${textD}" fill="#111"/>`,
      );
      return;
    }
    if (isSfx) {
      const rot = -8;
      pieces.push(
        `<g transform="rotate(${rot} ${cx.toFixed(1)} ${cy.toFixed(1)})"><path d="${textD}" fill="#ffd400" stroke="#111" stroke-width="${(size * 0.09).toFixed(1)}" stroke-linejoin="round" paint-order="stroke"/></g>`,
      );
      return;
    }
    const target = speakerPoint(panel, b, slot);
    const tail = target && b.type !== "thought" ? tailPath(cx, cy, rx, ry, target) : undefined;
    const shapeD =
      b.type === "shout" ? spikyPath(cx, cy, rx, ry) : b.type === "thought" ? cloudPath(cx, cy, rx, ry) : ellipsePath(cx, cy, rx, ry);
    const dash = b.type === "whisper" ? ` stroke-dasharray="${(stroke * 3).toFixed(1)} ${(stroke * 2).toFixed(1)}"` : "";
    if (tail) pieces.push(`<path d="${tail}" fill="#fff" stroke="#111" stroke-width="${stroke}" stroke-linejoin="round"${dash}/>`);
    pieces.push(`<path d="${shapeD}" fill="#fff" stroke="#111" stroke-width="${stroke}" stroke-linejoin="round"${dash}/>`);
    if (b.type === "thought") {
      pieces.push(`<path d="${ellipsePath(cx, cy, rx * 0.9, ry * 0.9)}" fill="#fff"/>`);
      if (target) {
        // bollicine verso il pensatore
        const dx = target.x - cx;
        const dy = target.y - cy;
        const d = Math.hypot(dx, dy) || 1;
        [1.15, 1.45, 1.7].forEach((k, i) => {
          const r = Math.max(6, Math.min(rx, ry) * (0.16 - i * 0.04));
          const px = cx + (dx / d) * ry * k * 1.3;
          const py = cy + (dy / d) * ry * k * 1.3;
          pieces.push(`<path d="${ellipsePath(px, py, r, r)}" fill="#fff" stroke="#111" stroke-width="${stroke}"/>`);
        });
      }
    }
    if (tail) pieces.push(`<path d="${tail}" fill="#fff" transform="translate(0,0)" style="mix-blend-mode:normal" stroke="none"/>`);
    // ricopre la giunzione tra codina e ovale
    if (tail) pieces.push(`<path d="${ellipsePath(cx, cy, Math.max(1, rx - stroke), Math.max(1, ry - stroke))}" fill="#fff"/>`);
    pieces.push(`<path d="${textD}" fill="#111"/>`);
  });
  return pieces.join("\n");
}
