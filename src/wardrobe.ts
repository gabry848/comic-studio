import { outfitImageFor, usableImage } from "./prompts.js";
import type { Character, ImageVersion, Outfit } from "./schemas.js";

/**
 * Guardaroba e versioni del personaggio. Ogni versione della model sheet ha il
 * suo vestito di base (quello con cui è disegnata), che è anche il principale
 * finché l'autore non ne sceglie un altro. Cambiare vestito principale non crea
 * versioni: una versione nuova nasce solo cambiando il personaggio.
 */

/** Il vestito di base della versione, creato se manca (senza immagine: va disegnato). */
export function ensureBaseOutfit(c: Character, sheet: ImageVersion, visual = c.outfit): Outfit {
  const found = c.outfits.find((o) => o.baseOf === sheet.id);
  if (found) return found;
  const base: Outfit = {
    id: `base-${sheet.id}`,
    name: "Vestito di base",
    description: "",
    visual,
    image: { status: "none", candidates: [] },
    scope: "version",
    sheetIds: [sheet.id],
    baseOf: sheet.id,
  };
  c.outfits.push(base);
  return base;
}

/** Il vestito si vede con questa versione del personaggio? */
export function outfitVisibleFor(o: Outfit, sheetId: string | undefined): boolean {
  return o.scope === "all" || !o.sheetIds.length || (Boolean(sheetId) && o.sheetIds.includes(sheetId!));
}

/** Vestiti da disegnare per la versione attuale: il suo vestito di base e quelli "per tutte le versioni" rimasti a versioni più vecchie. */
export function outfitsToDraw(c: Character): Outfit[] {
  const sheet = usableImage(c.sheet);
  if (!sheet) return [];
  const pending = (o: Outfit) => o.image.status === "queued" || o.image.status === "generating";
  const index = (id?: string) => c.sheet.candidates.findIndex((v) => v.id === id);
  const out: Outfit[] = [];
  const base = ensureBaseOutfit(c, sheet);
  if (!base.image.candidates.length && !pending(base)) out.push(base);
  for (const o of c.outfits) {
    if (o.baseOf || o.scope !== "all" || pending(o) || !o.image.candidates.length || outfitImageFor(o, sheet.id)) continue;
    if (index(sheet.id) > Math.max(...o.image.candidates.map((v) => index(v.basedOn)))) out.push(o);
  }
  return out;
}

/**
 * Guardaroba del modello precedente (un solo vestito di base con le model sheet
 * come immagini, vestito principale unico): ogni versione riceve il suo vestito
 * di base, le immagini già disegnate passano a lui, le sheet escono dal guardaroba.
 * Non disegna nulla. Restituisce true se ha cambiato qualcosa.
 */
export function migrateWardrobe(c: Character): boolean {
  let changed = false;
  const sheets = new Map(c.sheet.candidates.map((v) => [v.id, v]));
  // il vecchio vestito di base: ha le model sheet come immagini, o ne porta il nome (rifatto a mano)
  const legacy = (o: Outfit) => !o.baseOf && (o.image.candidates.some((v) => sheets.has(v.id)) || /^vestito di base$/i.test(o.name.trim()));
  for (const old of c.outfits.filter(legacy)) {
    const versions = new Set([...old.image.candidates.map((v) => v.basedOn ?? v.id), ...old.sheetIds]);
    for (const id of versions) {
      const sheet = sheets.get(id);
      if (!sheet) continue;
      const base = ensureBaseOutfit(c, sheet, old.visual);
      if (!base.description) base.description = old.description;
      if (old.visual) base.visual = old.visual;
      base.image.candidates.push(...old.image.candidates.filter((v) => v.basedOn === id && !sheets.has(v.id)));
      if (base.image.candidates.length) {
        base.image.status = "approved";
        base.image.approvedId = base.image.candidates.at(-1)!.id;
      }
    }
    c.outfits = c.outfits.filter((o) => o !== old);
    changed = true;
  }
  for (const sheet of c.sheet.candidates) {
    if (c.outfits.some((o) => o.baseOf === sheet.id)) continue;
    ensureBaseOutfit(c, sheet);
    changed = true;
  }
  if (c.defaultOutfitId) {
    c.defaultOutfitId = undefined;
    changed = true;
  }
  return changed;
}
