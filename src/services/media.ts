import { selectedVersion, usableImage } from "../prompts.js";
import { loadStory } from "../store.js";

/** Quale file mostrare per un elemento della storia, con una didascalia utile al QA. */

export interface ImageTarget {
  panelId?: string;
  characterId?: string;
  locationId?: string;
  page?: number;
  imageId?: string;
}

export async function resolveImage(storyId: string, t: ImageTarget): Promise<{ file: string; label: string }> {
  const s = await loadStory(storyId);
  let file: string | undefined;
  let label = "";
  if (t.panelId) {
    const p = s.panels.find((p) => p.id === t.panelId);
    if (!p) throw new Error(`Vignetta ${t.panelId} non trovata`);
    const v = t.imageId ? p.versions.find((v) => v.id === t.imageId) : selectedVersion(p);
    file = v?.file ?? p.thumb?.file;
    const balloonsText = p.balloons
      .map((b) => `${b.type}${b.speakerId ? ` di ${s.characters.find((c) => c.id === b.speakerId)?.name ?? b.speakerId}` : ""}: «${b.text}»`)
      .join(" | ");
    label = `Vignetta p${p.page}.${p.index} (${p.status}${v ? "" : ", thumbnail"}). Sceneggiatura: ${p.description}${
      v?.lettering === "model" && balloonsText ? `\nTESTO DISEGNATO NELL'IMMAGINE (da verificare parola per parola): ${balloonsText}` : ""
    }`;
  } else if (t.characterId) {
    const c = s.characters.find((c) => c.id === t.characterId);
    if (!c) throw new Error(`Personaggio ${t.characterId} non trovato`);
    const upload = t.imageId ? c.uploads.find((u) => u.id === t.imageId) : undefined;
    const v = upload ?? (t.imageId ? c.sheet.candidates.find((v) => v.id === t.imageId) : (usableImage(c.sheet) ?? c.uploads.at(-1)));
    file = v?.file;
    label =
      v?.engine === "upload"
        ? `Immagine di riferimento caricata dall'autore per ${c.name} (${v.id})`
        : `Model sheet di ${c.name}${v ? ` (${v.id}${v.id === c.sheet.approvedId ? ", approvata" : ""})` : ""}`;
  } else if (t.locationId) {
    const l = s.locations.find((l) => l.id === t.locationId);
    if (!l) throw new Error(`Luogo ${t.locationId} non trovato`);
    const upload = t.imageId ? l.uploads.find((u) => u.id === t.imageId) : undefined;
    const v = upload ?? (t.imageId ? l.image.candidates.find((v) => v.id === t.imageId) : (usableImage(l.image) ?? l.uploads.at(-1)));
    file = v?.file;
    label = v?.engine === "upload" ? `Immagine di riferimento caricata dall'autore per ${l.name} (${v.id})` : `Luogo ${l.name}`;
  } else if (t.page !== undefined) {
    const pg = s.pages.find((p) => p.number === t.page);
    file = pg?.rendered ?? pg?.sheet?.file;
    label = `Tavola ${t.page}`;
  }
  if (!file) throw new Error("Nessuna immagine disponibile per questo elemento (ancora da generare?)");
  return { file, label };
}
