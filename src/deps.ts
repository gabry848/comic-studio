import { createHash } from "node:crypto";
import { panelGenerationSize } from "./layout.js";
import { characterSheetPackage, locationPackage, panelPackage, selectedVersion, usableImage } from "./prompts.js";
import type { Character, ImageVersion, Location, Panel, Story } from "./schemas.js";

/**
 * Impronte delle dipendenze: ogni immagine generata ricorda da cosa è nata
 * (ImageVersion.basis, una chiave per dipendenza) e qui si confronta con lo
 * stato attuale della storia. Niente si rigenera da solo: si dice cosa è
 * rimasto indietro e perché. Le chiavi vengono dai pacchetti di prompts.ts.
 */

function fingerprint(v: unknown): string {
  return createHash("sha1").update(JSON.stringify(v)).digest("hex").slice(0, 16);
}

/** Impronta di un pacchetto di generazione: dipendenza → hash. */
export function basisOf(deps: Record<string, unknown> | undefined): Record<string, string> | undefined {
  if (!deps) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(deps)) if (v !== undefined) out[k] = fingerprint(v);
  return out;
}

export interface OutdatedReason {
  key: string;
  text: string;
}

export interface OutdatedItem {
  reasons: OutdatedReason[];
  /** Riferimenti a loro volta da aggiornare: conviene ridisegnarli prima */
  first?: string[];
}

/** Elementi con l'immagine in uso rimasta indietro, per id. */
export interface Outdated {
  characters: Record<string, OutdatedItem>;
  locations: Record<string, OutdatedItem>;
  panels: Record<string, OutdatedItem>;
  thumbs: Record<string, OutdatedItem>;
}

/** Le foto dell'autore non dipendono dai prompt: non invecchiano. */
const generated = (v: ImageVersion | undefined) => (v && v.engine !== "upload" ? v : undefined);

function sheetBasis(story: Story, c: Character) {
  return basisOf(characterSheetPackage(story, c).deps)!;
}

function locationBasis(story: Story, l: Location) {
  return basisOf(locationPackage(story, l).deps)!;
}

/** Come in runJob: le bozze senza riferimenti né testo, le finali con il lettering con cui sono state disegnate. */
function panelBasis(story: Story, panel: Panel, v: ImageVersion, thumb: boolean) {
  const size = panelGenerationSize(story, panel, thumb);
  return basisOf(panelPackage(story, panel, { withRefs: !thumb, lettering: v.lettering === "model" ? "model" : "none", ...size }).deps)!;
}

type Change = "changed" | "added" | "removed";

/** Perché, in una frase per l'autore. */
function reasonText(story: Story, key: string, change: Change): string {
  const [what = key, sub] = key.split("/");
  const id = what.slice(2);
  if (what.startsWith("c:")) {
    const name = story.characters.find((c) => c.id === id)?.name ?? id;
    if (sub) return change === "changed" ? `${name} ha un'altra immagine di riferimento` : change === "added" ? `${name} ora ha un'immagine di riferimento` : `${name} non ha più un'immagine di riferimento`;
    return change === "changed" ? `${name}: nome, aspetto o vestito sono cambiati` : change === "added" ? `${name} ora è nella vignetta` : `${name} non è più nella vignetta`;
  }
  if (what.startsWith("l:")) {
    const name = story.locations.find((l) => l.id === id)?.name ?? id;
    if (sub) return change === "changed" ? `«${name}» ha altre immagini di riferimento` : change === "added" ? `«${name}» ora ha un'immagine` : `«${name}» non ha più immagini`;
    return change === "changed" ? `«${name}»: nome o descrizione visiva sono cambiati` : "La vignetta è in un altro ambiente";
  }
  if (what.startsWith("s:")) {
    const label = story.scenes.find((s) => s.id === id)?.label || id;
    return change === "changed" ? `Scena «${label}»: ora, meteo, note o mappa sono cambiati` : "La vignetta è in un'altra scena";
  }
  switch (key) {
    case "style":
      return change === "added" ? "Lo stile grafico è stato scelto dopo" : change === "removed" ? "Lo stile grafico è stato tolto" : "Lo stile grafico è cambiato";
    case "format":
      return "Il formato della vignetta è cambiato";
    case "panel":
      return "La sceneggiatura della vignetta è cambiata";
    case "balloons":
      return change === "removed" ? "Le nuvolette disegnate nell'immagine sono state tolte" : "Il testo delle nuvolette disegnate nell'immagine è cambiato";
    case "char":
      return "Nome, aspetto, vestito o carattere sono cambiati";
    case "loc":
      return "Nome o descrizione visiva sono cambiati";
    case "uploads":
      return "Le immagini caricate come riferimento sono cambiate";
  }
  return `${key}: cambiato`;
}

function compare(story: Story, basis: Record<string, string>, now: Record<string, string>): OutdatedReason[] {
  const reasons: OutdatedReason[] = [];
  for (const key of new Set([...Object.keys(basis), ...Object.keys(now)])) {
    if (basis[key] === now[key]) continue;
    const text = reasonText(story, key, !(key in basis) ? "added" : !(key in now) ? "removed" : "changed");
    // cambiare ambiente o scena toglie la vecchia chiave e aggiunge la nuova: una frase sola
    if (!reasons.some((r) => r.text === text)) reasons.push({ key, text });
  }
  return reasons;
}

/** Cosa è rimasto indietro rispetto allo stato attuale della storia (model sheet, ambienti, vignette, bozze). */
export function outdatedOf(story: Story): Outdated {
  const out: Outdated = { characters: {}, locations: {}, panels: {}, thumbs: {} };
  for (const c of story.characters) {
    const v = generated(usableImage(c.sheet));
    const reasons = v?.basis ? compare(story, v.basis, sheetBasis(story, c)) : [];
    if (reasons.length) out.characters[c.id] = { reasons };
  }
  for (const l of story.locations) {
    const v = generated(usableImage(l.image));
    const reasons = v?.basis ? compare(story, v.basis, locationBasis(story, l)) : [];
    if (reasons.length) out.locations[l.id] = { reasons };
  }
  for (const p of story.panels) {
    const v = generated(selectedVersion(p));
    if (v?.basis) {
      const now = panelBasis(story, p, v, false);
      const reasons = compare(story, v.basis, now);
      if (reasons.length) {
        const first = Object.keys(now).flatMap((key) => {
          const id = key.slice(2);
          if (key.startsWith("c:") && !key.includes("/") && out.characters[id]) return [`la model sheet di ${story.characters.find((c) => c.id === id)!.name}`];
          if (key.startsWith("l:") && !key.includes("/") && out.locations[id]) return [`l'immagine di «${story.locations.find((l) => l.id === id)!.name}»`];
          return [];
        });
        out.panels[p.id] = first.length ? { reasons, first } : { reasons };
      }
    }
    const t = generated(p.thumb);
    const thumbReasons = t?.basis ? compare(story, t.basis, panelBasis(story, p, t, true)) : [];
    if (thumbReasons.length) out.thumbs[p.id] = { reasons: thumbReasons };
  }
  return out;
}

/**
 * Immagini nate prima delle impronte: prendono quella dello stato attuale,
 * così da qui in avanti ogni modifica si vede. Va chiamata prima di modificare
 * la storia, altrimenti la modifica stessa finirebbe nell'impronta.
 */
export function stampMissingBasis(story: Story): void {
  const stamp = (versions: (ImageVersion | undefined)[], basis: () => Record<string, string>) => {
    let b: Record<string, string> | undefined;
    for (const v of versions) if (generated(v) && !v!.basis) v!.basis = { ...(b ??= basis()) };
  };
  for (const c of story.characters) stamp(c.sheet.candidates, () => sheetBasis(story, c));
  for (const l of story.locations) stamp(l.image.candidates, () => locationBasis(story, l));
  for (const p of story.panels) {
    for (const v of p.versions) stamp([v], () => panelBasis(story, p, v, false));
    stamp([p.thumb], () => panelBasis(story, p, p.thumb!, true));
  }
}

export type OutdatedKind = "character" | "location" | "panel" | "thumb";
export const OUTDATED_GROUP = { character: "characters", location: "locations", panel: "panels", thumb: "thumbs" } as const satisfies Record<OutdatedKind, keyof Outdated>;

/** Ciò che è invecchiato passando da `before` ad `after`: elementi nuovi, o vecchi con motivi in più (solo quelli nuovi). */
export function outdatedDelta(before: Outdated, after: Outdated): Outdated {
  const out: Outdated = { characters: {}, locations: {}, panels: {}, thumbs: {} };
  for (const group of Object.values(OUTDATED_GROUP)) {
    for (const [id, item] of Object.entries(after[group])) {
      const known = new Set(before[group][id]?.reasons.map((r) => r.text));
      const reasons = item.reasons.filter((r) => !known.has(r.text));
      if (reasons.length) out[group][id] = { ...item, reasons };
    }
  }
  return out;
}

/** Cosa farebbe invecchiare una modifica, provata su una copia della storia (niente viene salvato). */
export function impactOf(story: Story, change: (s: Story) => void): Outdated {
  const s = structuredClone(story);
  // come in updateStory: le immagini senza impronta la prendono prima della modifica
  stampMissingBasis(s);
  const before = outdatedOf(s);
  change(s);
  return outdatedDelta(before, outdatedOf(s));
}

/** "Va bene così": l'immagine in uso prende l'impronta dello stato attuale, senza ridisegnarla. */
export function acceptImage(story: Story, kind: OutdatedKind, id: string): boolean {
  if (kind === "character") {
    const c = story.characters.find((x) => x.id === id);
    const v = c && generated(usableImage(c.sheet));
    if (v) v.basis = sheetBasis(story, c!);
    return Boolean(v);
  }
  if (kind === "location") {
    const l = story.locations.find((x) => x.id === id);
    const v = l && generated(usableImage(l.image));
    if (v) v.basis = locationBasis(story, l!);
    return Boolean(v);
  }
  const p = story.panels.find((x) => x.id === id);
  const v = p && generated(kind === "thumb" ? p.thumb : selectedVersion(p));
  if (v) v.basis = panelBasis(story, p!, v, kind === "thumb");
  return Boolean(v);
}
