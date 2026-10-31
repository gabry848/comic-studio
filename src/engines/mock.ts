import { createHash } from "node:crypto";
import sharp from "sharp";
import { EngineError, type GenRequest, type GenResult, type ImageEngine } from "./types.js";

/**
 * Motore finto, gratuito: produce segnaposto colorati con il riassunto del
 * prompt. Serve per provare tutto il flusso (layout, coda, widget, PDF)
 * senza spendere nulla. Variabili: MOCK_DELAY_MS, MOCK_FAIL_RATE (0..1).
 */

function escapeXml(s: string): string {
  return s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);
}

function wrap(text: string, max: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    if ((line + " " + w).trim().length > max) {
      if (line) lines.push(line);
      line = w;
    } else line = (line + " " + w).trim();
  }
  if (line) lines.push(line);
  return lines;
}

export class MockEngine {
  id = "mock" as const;
  supportsRefs = true;
  concurrency = 4;

  defaultModel(): string {
    return "mock-v1";
  }

  async health() {
    return { ok: true, detail: "Motore finto attivo (nessun costo)" };
  }

  async generate(req: GenRequest): Promise<GenResult> {
    const delay = Number(process.env.MOCK_DELAY_MS ?? 150);
    if (delay > 0) await new Promise((r) => setTimeout(r, delay));
    const failRate = Number(process.env.MOCK_FAIL_RATE ?? 0);
    if (failRate > 0 && Math.random() < failRate) throw new EngineError("Errore simulato del motore finto", true);
    const n = req.n ?? 1;
    const images: Buffer[] = [];
    for (let i = 0; i < n; i++) {
      const hash = createHash("sha1").update(req.prompt + i).digest();
      const hue = hash[0]! * 1.4;
      const { width, height } = req;
      const scene = req.prompt.match(/SCENE:\s*([^\n]+)/)?.[1] ?? req.prompt.slice(0, 200);
      const lines = wrap(scene, Math.max(20, Math.floor(width / 22))).slice(0, 8);
      const fs = Math.round(Math.min(width, height) / 22);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
        <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="hsl(${hue},55%,72%)"/><stop offset="1" stop-color="hsl(${(hue + 60) % 360},45%,45%)"/>
        </linearGradient></defs>
        <rect width="100%" height="100%" fill="url(#g)"/>
        <circle cx="${width * 0.7}" cy="${height * 0.35}" r="${Math.min(width, height) * 0.18}" fill="rgba(255,255,255,0.35)"/>
        <text x="24" y="${fs * 1.6}" font-family="sans-serif" font-size="${fs}" font-weight="bold" fill="#111">${escapeXml(`${req.purpose.toUpperCase()} · ${width}×${height} · refs ${req.refs.length}`)}</text>
        ${lines
          .map(
            (l, k) =>
              `<text x="24" y="${fs * (3.2 + k * 1.35)}" font-family="sans-serif" font-size="${fs * 0.85}" fill="#111">${escapeXml(l)}</text>`,
          )
          .join("")}
      </svg>`;
      images.push(await sharp(Buffer.from(svg)).png().toBuffer());
    }
    return {
      images,
      mime: "image/png",
      engine: "mock",
      model: "mock-v1",
      costUsd: 0,
      width: req.width,
      height: req.height,
    };
  }
}

export const _typecheck: ImageEngine = new MockEngine();
