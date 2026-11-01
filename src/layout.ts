import type { Page, Panel, Rect, SizeClass, Story } from "./schemas.js";

/**
 * Impaginazione: libreria di template di tavola su una griglia 12x12,
 * scelta automatica del template in base al "peso" delle vignette e calcolo
 * dei rettangoli in pixel. La dimensione di generazione di ogni vignetta
 * deriva dal suo slot, così l'immagine nasce già nel formato giusto.
 */

export interface TemplateCell {
  x: number;
  y: number;
  w: number;
  h: number;
  size: SizeClass;
}

export interface PageTemplate {
  id: string;
  name: string;
  description: string;
  cells: TemplateCell[];
}

const G = 12;

const cell = (x: number, y: number, w: number, h: number, size: SizeClass): TemplateCell => ({
  x,
  y,
  w,
  h,
  size,
});

export const TEMPLATES: PageTemplate[] = [
  {
    id: "splash",
    name: "Splash",
    description: "Una sola vignetta a tavola intera: rivelazioni, momenti culminanti, apertura",
    cells: [cell(0, 0, 12, 12, "splash")],
  },
  {
    id: "two-tiers",
    name: "Due strisce",
    description: "Due vignette larghe: paesaggio + reazione, prima/dopo",
    cells: [cell(0, 0, 12, 6, "wide"), cell(0, 6, 12, 6, "wide")],
  },
  {
    id: "big-top-1",
    name: "Grande sopra + striscia",
    description: "Vignetta dominante in alto e una striscia sotto",
    cells: [cell(0, 0, 12, 8, "splash"), cell(0, 8, 12, 4, "wide")],
  },
  {
    id: "three-tiers",
    name: "Tre strisce",
    description: "Tre vignette larghe, ritmo cinematografico",
    cells: [cell(0, 0, 12, 4, "wide"), cell(0, 4, 12, 4, "wide"), cell(0, 8, 12, 4, "wide")],
  },
  {
    id: "tall-left-2",
    name: "Colonna a sinistra + 2",
    description: "Vignetta verticale a sinistra (figura intera, caduta, altezza) e due a destra",
    cells: [cell(0, 0, 6, 12, "tall"), cell(6, 0, 6, 6, "normal"), cell(6, 6, 6, 6, "normal")],
  },
  {
    id: "tall-right-2",
    name: "2 + colonna a destra",
    description: "Due vignette a sinistra e una verticale a destra",
    cells: [cell(0, 0, 6, 6, "normal"), cell(0, 6, 6, 6, "normal"), cell(6, 0, 6, 12, "tall")],
  },
  {
    id: "wide-top-2",
    name: "Larga sopra + 2",
    description: "Establishing shot largo e due vignette sotto",
    cells: [cell(0, 0, 12, 6, "wide"), cell(0, 6, 6, 6, "normal"), cell(6, 6, 6, 6, "normal")],
  },
  {
    id: "two-wide-bottom",
    name: "2 + larga sotto",
    description: "Due vignette e una larga di chiusura",
    cells: [cell(0, 0, 6, 6, "normal"), cell(6, 0, 6, 6, "normal"), cell(0, 6, 12, 6, "wide")],
  },
  {
    id: "grid-4",
    name: "Griglia 4",
    description: "Quattro vignette regolari: dialogo bilanciato",
    cells: [
      cell(0, 0, 6, 6, "normal"),
      cell(6, 0, 6, 6, "normal"),
      cell(0, 6, 6, 6, "normal"),
      cell(6, 6, 6, 6, "normal"),
    ],
  },
  {
    id: "wide-top-3",
    name: "Larga sopra + 3",
    description: "Establishing largo e tre vignette piccole sotto",
    cells: [
      cell(0, 0, 12, 6, "wide"),
      cell(0, 6, 4, 6, "small"),
      cell(4, 6, 4, 6, "small"),
      cell(8, 6, 4, 6, "small"),
    ],
  },
  {
    id: "three-wide-bottom",
    name: "3 + larga sotto",
    description: "Tre vignette piccole e una larga di chiusura",
    cells: [
      cell(0, 0, 4, 6, "small"),
      cell(4, 0, 4, 6, "small"),
      cell(8, 0, 4, 6, "small"),
      cell(0, 6, 12, 6, "wide"),
    ],
  },
  {
    id: "1-2-1",
    name: "1-2-1",
    description: "Larga, due vignette affiancate, larga: apertura e chiusura forti",
    cells: [
      cell(0, 0, 12, 4, "wide"),
      cell(0, 4, 6, 4, "normal"),
      cell(6, 4, 6, 4, "normal"),
      cell(0, 8, 12, 4, "wide"),
    ],
  },
  {
    id: "tall-left-3",
    name: "Colonna a sinistra + 3",
    description: "Una vignetta verticale e tre impilate a destra",
    cells: [
      cell(0, 0, 5, 12, "tall"),
      cell(5, 0, 7, 4, "normal"),
      cell(5, 4, 7, 4, "normal"),
      cell(5, 8, 7, 4, "normal"),
    ],
  },
  {
    id: "2-1-2",
    name: "2-1-2",
    description: "Due vignette, una larga al centro, due vignette: classico con climax centrale",
    cells: [
      cell(0, 0, 6, 4, "normal"),
      cell(6, 0, 6, 4, "normal"),
      cell(0, 4, 12, 4, "wide"),
      cell(0, 8, 6, 4, "normal"),
      cell(6, 8, 6, 4, "normal"),
    ],
  },
  {
    id: "wide-top-4",
    name: "Larga sopra + 4",
    description: "Establishing largo e griglia di quattro",
    cells: [
      cell(0, 0, 12, 4, "wide"),
      cell(0, 4, 6, 4, "normal"),
      cell(6, 4, 6, 4, "normal"),
      cell(0, 8, 6, 4, "normal"),
      cell(6, 8, 6, 4, "normal"),
    ],
  },
  {
    id: "1-3-1",
    name: "1-3-1",
    description: "Larga, tre reazioni piccole, larga",
    cells: [
      cell(0, 0, 12, 4, "wide"),
      cell(0, 4, 4, 4, "small"),
      cell(4, 4, 4, 4, "small"),
      cell(8, 4, 4, 4, "small"),
      cell(0, 8, 12, 4, "wide"),
    ],
  },
  {
    id: "grid-6",
    name: "Griglia 6",
    description: "Sei vignette regolari (2x3): dialoghi e sequenze",
    cells: [
      cell(0, 0, 6, 4, "normal"),
      cell(6, 0, 6, 4, "normal"),
      cell(0, 4, 6, 4, "normal"),
      cell(6, 4, 6, 4, "normal"),
      cell(0, 8, 6, 4, "normal"),
      cell(6, 8, 6, 4, "normal"),
    ],
  },
  {
    id: "3-3",
    name: "3+3",
    description: "Due file da tre vignette strette",
    cells: [
      cell(0, 0, 4, 6, "small"),
      cell(4, 0, 4, 6, "small"),
      cell(8, 0, 4, 6, "small"),
      cell(0, 6, 4, 6, "small"),
      cell(4, 6, 4, 6, "small"),
      cell(8, 6, 4, 6, "small"),
    ],
  },
  {
    id: "2-big-3",
    name: "2 + grande + 3",
    description: "Due piccole, una dominante larga, tre piccole: azione con momento chiave",
    cells: [
      cell(0, 0, 6, 3, "small"),
      cell(6, 0, 6, 3, "small"),
      cell(0, 3, 12, 6, "wide"),
      cell(0, 9, 4, 3, "small"),
      cell(4, 9, 4, 3, "small"),
      cell(8, 9, 4, 3, "small"),
    ],
  },
  {
    id: "3-1-3",
    name: "3-1-3",
    description: "Tre piccole, una larga, tre piccole: sequenze rapide",
    cells: [
      cell(0, 0, 4, 4, "small"),
      cell(4, 0, 4, 4, "small"),
      cell(8, 0, 4, 4, "small"),
      cell(0, 4, 12, 4, "wide"),
      cell(0, 8, 4, 4, "small"),
      cell(4, 8, 4, 4, "small"),
      cell(8, 8, 4, 4, "small"),
    ],
  },
  {
    id: "2-2-2-2",
    name: "2x4",
    description: "Otto vignette su quattro file da due: il ritmo classico delle scene d'azione",
    cells: [0, 3, 6, 9].flatMap((y) => [0, 6].map((x) => cell(x, y, 6, 3, "small"))),
  },
  {
    id: "3-2-3",
    name: "3-2-3",
    description: "Tre piccole, due medie, tre piccole: azione serrata con un momento più largo al centro",
    cells: [
      cell(0, 0, 4, 4, "small"),
      cell(4, 0, 4, 4, "small"),
      cell(8, 0, 4, 4, "small"),
      cell(0, 4, 6, 4, "normal"),
      cell(6, 4, 6, 4, "normal"),
      cell(0, 8, 4, 4, "small"),
      cell(4, 8, 4, 4, "small"),
      cell(8, 8, 4, 4, "small"),
    ],
  },
  {
    id: "grid-9",
    name: "Griglia 9",
    description: "Nove vignette (3x3): ritmo serrato, stile Watchmen",
    cells: [0, 4, 8].flatMap((y) => [0, 4, 8].map((x) => cell(x, y, 4, 4, "small"))),
  },
];

export function getTemplate(id: string): PageTemplate {
  const t = TEMPLATES.find((t) => t.id === id);
  if (!t) throw new Error(`Template di tavola sconosciuto: ${id}. Disponibili: ${TEMPLATES.map((t) => t.id).join(", ")}`);
  return t;
}

const COMPAT: Record<SizeClass, Partial<Record<SizeClass, number>>> = {
  splash: { splash: 3, wide: 2, tall: 1 },
  wide: { wide: 3, splash: 2, normal: 1 },
  tall: { tall: 3, normal: 1, splash: 1 },
  normal: { normal: 3, small: 2, wide: 1, tall: 1 },
  small: { small: 3, normal: 2 },
};

/** Sceglie il template con lo stesso numero di vignette che meglio rispetta i pesi richiesti. */
export function chooseTemplate(sizes: SizeClass[]): PageTemplate {
  const candidates = TEMPLATES.filter((t) => t.cells.length === sizes.length);
  if (candidates.length === 0) {
    throw new Error(
      `Nessun template per ${sizes.length} vignette in una tavola (massimo ${Math.max(...TEMPLATES.map((t) => t.cells.length))}). Dividi la tavola.`,
    );
  }
  let best = candidates[0]!;
  let bestScore = -Infinity;
  for (const t of candidates) {
    const score = t.cells.reduce((acc, c, i) => acc + (COMPAT[sizes[i]!][c.size] ?? -2), 0);
    if (score > bestScore) {
      best = t;
      bestScore = score;
    }
  }
  return best;
}

/** Converte una cella di griglia in rettangolo in pixel di tavola. */
export function cellToRect(c: TemplateCell, fmt: Story["pageFormat"]): Rect {
  const innerW = fmt.width - 2 * fmt.margin;
  const innerH = fmt.height - 2 * fmt.margin;
  const unitW = innerW / G;
  const unitH = innerH / G;
  const half = fmt.gutter / 2;
  const x0 = fmt.margin + c.x * unitW + (c.x > 0 ? half : 0);
  const y0 = fmt.margin + c.y * unitH + (c.y > 0 ? half : 0);
  const x1 = fmt.margin + (c.x + c.w) * unitW - (c.x + c.w < G ? half : 0);
  const y1 = fmt.margin + (c.y + c.h) * unitH - (c.y + c.h < G ? half : 0);
  return { x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0) };
}

/** Rispecchia orizzontalmente un template per la lettura manga (destra→sinistra). */
function mirror(c: TemplateCell): TemplateCell {
  return { ...c, x: G - c.x - c.w };
}

/**
 * Ricalcola template e slot di tutte le tavole. Rispetta i templateId già
 * impostati se compatibili con il numero di vignette.
 */
export function layoutStory(story: Story): { page: number; templateId: string }[] {
  const out: { page: number; templateId: string }[] = [];
  for (const page of story.pages) {
    const panels = panelsOfPage(story, page.number);
    if (panels.length === 0) continue;
    let template: PageTemplate;
    if (page.templateId) {
      const t = TEMPLATES.find((t) => t.id === page.templateId);
      template = t && t.cells.length === panels.length ? t : chooseTemplate(panels.map((p) => p.size));
    } else {
      template = chooseTemplate(panels.map((p) => p.size));
    }
    page.templateId = template.id;
    page.slots = {};
    panels.forEach((p, i) => {
      let c = template.cells[i]!;
      if (story.readingDirection === "rtl") c = mirror(c);
      page.slots[p.id] = cellToRect(c, story.pageFormat);
    });
    out.push({ page: page.number, templateId: template.id });
  }
  return out;
}

export function panelsOfPage(story: Story, pageNumber: number): Panel[] {
  return story.panels.filter((p) => p.page === pageNumber).sort((a, b) => a.index - b.index);
}

export function slotOf(story: Story, panel: Panel): Rect | undefined {
  return story.pages.find((p) => p.number === panel.page)?.slots[panel.id];
}

/**
 * Dimensioni di generazione per un rapporto d'aspetto: multipli di 16,
 * rapporto limitato tra 1:3 e 3:1 (vincolo dei modelli GPT Image) e lato
 * lungo pari a `longSide`.
 */
export const MIN_PIXELS = 1024 * 1024; // sotto questa area OpenAI rifiuta la richiesta
export const MAX_PIXELS = 2560 * 1440; // oltre è "sperimentale" per GPT Image
export const MAX_SIDE = 3840;

export function generationSize(aspect: number, longSide = 1536): { width: number; height: number } {
  const a = Math.min(3, Math.max(1 / 3, aspect));
  let w = a >= 1 ? longSide : longSide * a;
  let h = a >= 1 ? longSide / a : longSide;
  // area minima e massima mantenendo il rapporto d'aspetto
  const area = w * h;
  if (area < MIN_PIXELS) {
    const k = Math.sqrt(MIN_PIXELS / area);
    w *= k;
    h *= k;
  } else if (area > MAX_PIXELS) {
    const k = Math.sqrt(MAX_PIXELS / area);
    w *= k;
    h *= k;
  }
  const k2 = Math.min(1, MAX_SIDE / Math.max(w, h));
  w *= k2;
  h *= k2;
  // multipli di 16; arrotondando per eccesso non si scende sotto l'area minima
  const up16 = (v: number) => Math.ceil(v / 16) * 16;
  const dn16 = (v: number) => Math.max(16, Math.floor(v / 16) * 16);
  let width = up16(w);
  let height = up16(h);
  if (width * height > MAX_PIXELS) {
    width = dn16(w);
    height = dn16(h);
  }
  return { width, height };
}

/** Dimensioni con cui si disegna una vignetta: le bozze più piccole, le finali con il lato lungo configurato. */
export function panelGenerationSize(story: Story, panel: Panel, thumb = false): { width: number; height: number } {
  const slot = slotOf(story, panel);
  return generationSize(slot ? slot.w / slot.h : 1, thumb ? 1024 : Number(process.env.COMIC_PANEL_LONG_SIDE ?? 1536));
}

export function pageAspect(story: Story): number {
  return story.pageFormat.width / story.pageFormat.height;
}

export type { Page };
