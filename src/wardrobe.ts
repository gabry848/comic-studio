import type { Character, ImageVersion, Outfit } from "./schemas.js";
import { slugify } from "./store.js";

/**
 * Il vestito principale sta nel guardaroba come gli altri. Le model sheet lo
 * indossano, quindi ogni sheet è anche la sua immagine per quella versione.
 */

/** Crea nel guardaroba il vestito che il personaggio indossa, se non c'è ancora. */
export function ensureBaseOutfit(c: Character): Outfit {
  const current = c.outfits.find((o) => o.id === c.defaultOutfitId);
  if (current) return current;
  let id = slugify("Vestito di base");
  while (c.outfits.some((o) => o.id === id)) id += "-2";
  const base: Outfit = { id, name: "Vestito di base", description: "", visual: c.outfit, image: { status: "approved", candidates: [] }, scope: "all", sheetIds: [], reuse: {} };
  c.outfits.unshift(base);
  c.defaultOutfitId = id;
  return base;
}

/**
 * Nuove versioni della model sheet: il vestito principale le ha già addosso.
 * Di norma la sheet diventa la sua immagine per quella versione; se il vestito è
 * appena stato reso principale (keepImageId) si tiene la sua immagine anche lì.
 */
export function linkDefaultOutfit(c: Character, versions: ImageVersion[], keepImageId?: string): void {
  const o = ensureBaseOutfit(c);
  const keep = keepImageId && o.image.candidates.some((v) => v.id === keepImageId) ? keepImageId : undefined;
  for (const v of versions) {
    if (v.engine === "upload") continue;
    if (keep) o.reuse[v.id] = keep;
    else if (!o.image.candidates.some((x) => x.id === v.id)) o.image.candidates.push({ ...v, basedOn: v.id });
    if (o.scope === "version" && !o.sheetIds.includes(v.id)) o.sheetIds.push(v.id);
  }
  const last = keep ?? o.image.candidates.at(-1)?.id;
  if (last && o.image.status !== "queued" && o.image.status !== "generating") {
    o.image.approvedId = last;
    o.image.status = "approved";
  }
}

/** Versioni della model sheet per cui il vestito ha già un'immagine (disegnata o tenuta). */
export function outfitVersions(o: Outfit): string[] {
  return [...o.image.candidates.map((v) => v.basedOn).filter((x): x is string => Boolean(x)), ...Object.keys(o.reuse)];
}

/** Il vestito si vede con questa versione del personaggio? */
export function outfitVisibleFor(o: Outfit, sheetId: string | undefined): boolean {
  return o.scope === "all" || (Boolean(sheetId) && o.sheetIds.includes(sheetId!));
}

/** Personaggi già disegnati senza vestito principale nel guardaroba (storie create prima). Restituisce quanti ne sistema. */
export function addMissingBaseOutfits(characters: Character[]): number {
  let n = 0;
  for (const c of characters) {
    if (c.defaultOutfitId || !c.sheet.candidates.some((v) => v.engine !== "upload")) continue;
    linkDefaultOutfit(c, c.sheet.candidates);
    n++;
  }
  return n;
}
