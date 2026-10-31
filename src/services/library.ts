import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { getConfig } from "../config.js";
import { approvedImage, usableImage } from "../prompts.js";
import { ImageVersion, NarrativeStyle, Style, type Story } from "../schemas.js";
import { addLog, loadStory, newId, slugify, storyFile, updateStory, withLock, writeAtomic } from "../store.js";

/**
 * Libreria di template comune a tutti i progetti: personaggi, luoghi, stili
 * grafici e narrativi pubblicati da una storia e riusabili in un'altra.
 * Usare un template ne copia i dati nella storia (con templateRef): le modifiche
 * nella storia non toccano il template, e "aggiorna dal template" li ricopia.
 */

export const TemplateKind = z.enum(["character", "location", "style", "narrative"]);
export type TemplateKind = z.infer<typeof TemplateKind>;

const TemplateImage = ImageVersion.extend({ role: z.enum(["sheet", "upload", "sample"]) });

export const LibraryTemplate = z.object({
  id: z.string(),
  kind: TemplateKind,
  name: z.string(),
  version: z.number().int().min(1),
  data: z.record(z.string(), z.unknown()),
  /** file relativi alla cartella del template */
  images: z.array(TemplateImage).default([]),
  sourceStoryId: z.string().optional(),
  publishedAt: z.string(),
  updatedAt: z.string(),
});
export type LibraryTemplate = z.infer<typeof LibraryTemplate>;

const TEMPLATE_ID = /^tpl_[a-f0-9]{8}$/;

function libraryDir(): string {
  return path.join(getConfig().dataDir, "library");
}

function templateDir(id: string): string {
  if (!TEMPLATE_ID.test(id)) throw new Error(`templateId non valido: ${id}`);
  return path.join(libraryDir(), id);
}

/** Percorso assoluto di un file del template, senza uscire dalla sua cartella. */
export function templateFile(id: string, rel: string): string {
  const base = templateDir(id);
  const full = path.resolve(base, rel);
  if (!full.startsWith(base + path.sep)) throw new Error("Percorso fuori dalla cartella del template");
  return full;
}

export async function loadLibraryTemplate(id: string): Promise<LibraryTemplate> {
  const file = path.join(templateDir(id), "template.json");
  if (!existsSync(file)) throw new Error(`Template non trovato: ${id}`);
  return LibraryTemplate.parse(JSON.parse(await fs.readFile(file, "utf8")));
}

export async function listLibrary(kind?: TemplateKind) {
  if (!existsSync(libraryDir())) return [];
  const out: (Pick<LibraryTemplate, "id" | "kind" | "name" | "version" | "updatedAt" | "sourceStoryId"> & { cover?: string })[] = [];
  for (const e of await fs.readdir(libraryDir(), { withFileTypes: true })) {
    if (!e.isDirectory() || !TEMPLATE_ID.test(e.name)) continue;
    try {
      const t = await loadLibraryTemplate(e.name);
      if (kind && t.kind !== kind) continue;
      const cover = t.images.find((i) => i.role === "sheet" || i.role === "sample") ?? t.images[0];
      out.push({ id: t.id, kind: t.kind, name: t.name, version: t.version, updatedAt: t.updatedAt, sourceStoryId: t.sourceStoryId, cover: cover?.file });
    } catch {
      // template rovinato: lo saltiamo
    }
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

type Snapshot = { name: string; data: Record<string, unknown>; images: { version: ImageVersion; role: "sheet" | "upload" | "sample" }[]; ref?: { id: string } };

/** Dati e immagini dell'elemento da pubblicare, letti dalla storia. */
function snapshotOf(s: Story, kind: TemplateKind, entityId?: string): Snapshot {
  if (kind === "character") {
    const c = s.characters.find((c) => c.id === entityId);
    if (!c) throw new Error(`Personaggio ${entityId} non trovato`);
    const sheet = usableImage(c.sheet);
    return {
      name: c.name,
      data: { name: c.name, role: c.role, description: c.description, visual: c.visual, outfit: c.outfit, personality: c.personality, voice: c.voice },
      images: [...(sheet ? [{ version: sheet, role: "sheet" as const }] : []), ...c.uploads.map((u) => ({ version: u, role: "upload" as const }))],
      ref: c.templateRef,
    };
  }
  if (kind === "location") {
    const l = s.locations.find((l) => l.id === entityId);
    if (!l) throw new Error(`Luogo ${entityId} non trovato`);
    const img = usableImage(l.image);
    return {
      name: l.name,
      data: { name: l.name, description: l.description, visual: l.visual },
      images: [...(img ? [{ version: img, role: "sheet" as const }] : []), ...l.uploads.map((u) => ({ version: u, role: "upload" as const }))],
      ref: l.templateRef,
    };
  }
  if (kind === "style") {
    if (!s.style) throw new Error("La storia non ha ancora uno stile grafico");
    const sample = approvedImage(s.styleSamples) ?? s.styleSamples.candidates.at(-1);
    return { name: s.style.name, data: { ...s.style }, images: sample ? [{ version: sample, role: "sample" }] : [], ref: s.templateRefs.style };
  }
  if (!s.narrativeStyle) throw new Error("La storia non ha ancora uno stile narrativo");
  const n = s.narrativeStyle;
  return { name: n.voice.slice(0, 40) || n.tone.slice(0, 40) || "Stile narrativo", data: { ...n }, images: [], ref: s.templateRefs.narrative };
}

/**
 * Pubblica un elemento della storia nella libreria. Se l'elemento viene già da
 * un template (templateRef) ne crea una nuova versione, altrimenti un template nuovo.
 */
export async function publishToLibrary(storyId: string, kind: TemplateKind, entityId?: string, name?: string): Promise<LibraryTemplate> {
  const story = await loadStory(storyId);
  const snap = snapshotOf(story, kind, entityId);
  const existingId = snap.ref && existsSync(path.join(libraryDir(), snap.ref.id, "template.json")) ? snap.ref.id : undefined;
  const id = existingId ?? newId("tpl");
  const template = await withLock(`template:${id}`, async () => {
    const prev = existingId ? await loadLibraryTemplate(existingId) : undefined;
    const version = (prev?.version ?? 0) + 1;
    const images = [];
    for (const { version: v, role } of snap.images) {
      const rel = `v${version}/${role}-${v.id}${path.extname(v.file) || ".png"}`;
      await fs.mkdir(path.dirname(templateFile(id, rel)), { recursive: true });
      await fs.copyFile(storyFile(storyId, v.file), templateFile(id, rel));
      images.push({ ...v, file: rel, role });
    }
    const now = new Date().toISOString();
    const t = LibraryTemplate.parse({
      id,
      kind,
      name: name?.trim() || snap.name,
      version,
      data: snap.data,
      images,
      sourceStoryId: storyId,
      publishedAt: prev?.publishedAt ?? now,
      updatedAt: now,
    });
    await writeAtomic(path.join(templateDir(id), "template.json"), JSON.stringify(t, null, 2));
    return t;
  });
  await updateStory(storyId, (s) => {
    setTemplateRef(s, kind, entityId, { id, version: template.version });
    addLog(s, "user", `Pubblicato nella libreria: ${template.name} (v${template.version})`);
  });
  return template;
}

function setTemplateRef(s: Story, kind: TemplateKind, entityId: string | undefined, ref: { id: string; version: number }) {
  if (kind === "character") {
    const c = s.characters.find((c) => c.id === entityId);
    if (c) c.templateRef = ref;
  } else if (kind === "location") {
    const l = s.locations.find((l) => l.id === entityId);
    if (l) l.templateRef = ref;
  } else {
    s.templateRefs[kind] = ref;
  }
}

/** Copia le immagini del template nella cartella della storia come nuove versioni. */
async function copyImagesIn(t: LibraryTemplate, storyId: string, dir: string) {
  const out: { version: ImageVersion; role: string }[] = [];
  for (const img of t.images) {
    const { role, ...meta } = img;
    const id = newId("img");
    const rel = `${dir}/${role === "upload" ? "uploads/" : ""}${id}${path.extname(img.file) || ".png"}`;
    const dest = storyFile(storyId, rel);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.copyFile(templateFile(t.id, img.file), dest);
    out.push({ version: { ...meta, id, file: rel, createdAt: new Date().toISOString() }, role });
  }
  return out;
}

/** Usa un template in una storia: ne copia dati e immagini. Restituisce l'id dell'elemento creato. */
export async function useTemplate(storyId: string, templateId: string): Promise<{ kind: TemplateKind; id?: string }> {
  const t = await loadLibraryTemplate(templateId);
  const ref = { id: t.id, version: t.version };
  if (t.kind === "character" || t.kind === "location") {
    const story = await loadStory(storyId);
    const list: { id: string }[] = t.kind === "character" ? story.characters : story.locations;
    let id = slugify(String(t.data.name ?? t.name));
    while (list.some((x) => x.id === id)) id += "-2";
    const imgs = await copyImagesIn(t, storyId, `${t.kind === "character" ? "characters" : "locations"}/${id}`);
    const sheet = imgs.find((i) => i.role === "sheet")?.version;
    const asset = { status: sheet ? ("approved" as const) : ("none" as const), candidates: sheet ? [sheet] : [], approvedId: sheet?.id };
    const uploads = imgs.filter((i) => i.role === "upload").map((i) => i.version);
    await updateStory(storyId, (s) => {
      if (t.kind === "character") {
        const d = t.data as Record<string, string>;
        s.characters.push({
          id,
          name: d.name ?? t.name,
          role: (d.role as Story["characters"][number]["role"]) ?? "main",
          description: d.description ?? "",
          visual: d.visual ?? "",
          outfit: d.outfit ?? "",
          personality: d.personality ?? "",
          voice: d.voice ?? "",
          sheet: asset,
          uploads,
          templateRef: ref,
          outfits: [],
          mainOutfits: {},
        });
      } else {
        const d = t.data as Record<string, string>;
        s.locations.push({ id, name: d.name ?? t.name, description: d.description ?? "", visual: d.visual ?? "", image: asset, uploads, templateRef: ref });
      }
      addLog(s, "user", `Dalla libreria: ${t.name} (v${t.version})`);
    });
    return { kind: t.kind, id };
  }
  const imgs = t.kind === "style" ? await copyImagesIn(t, storyId, "style") : [];
  await updateStory(storyId, (s) => {
    if (t.kind === "style") {
      s.style = Style.parse(t.data);
      const sample = imgs[0]?.version;
      if (sample) {
        s.styleSamples.candidates.push(sample);
        s.styleSamples.approvedId = sample.id;
        s.styleSamples.status = "approved";
      }
    } else {
      s.narrativeStyle = NarrativeStyle.parse(t.data);
    }
    s.templateRefs[t.kind as "style" | "narrative"] = ref;
    addLog(s, "user", `Dalla libreria: ${t.name} (v${t.version})`);
  });
  return { kind: t.kind };
}

/** Ricopia nella storia l'ultima versione del template da cui viene l'elemento. */
export async function updateFromTemplate(storyId: string, kind: TemplateKind, entityId?: string): Promise<{ from: number; to: number }> {
  const story = await loadStory(storyId);
  const snap = snapshotOf(story, kind, entityId);
  if (!snap.ref) throw new Error("Questo elemento non viene da un template della libreria");
  const t = await loadLibraryTemplate(snap.ref.id);
  const from = (snap.ref as { version?: number }).version ?? 0;
  const ref = { id: t.id, version: t.version };
  if (kind === "character" || kind === "location") {
    const imgs = await copyImagesIn(t, storyId, `${kind === "character" ? "characters" : "locations"}/${entityId}`);
    await updateStory(storyId, (s) => {
      const member = kind === "character" ? s.characters.find((c) => c.id === entityId) : s.locations.find((l) => l.id === entityId);
      if (!member) throw new Error(`${kind} ${entityId} non trovato`);
      const { name: _n, ...fields } = t.data as Record<string, string>;
      Object.assign(member, Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)));
      const asset = "sheet" in member ? member.sheet : member.image;
      const sheet = imgs.find((i) => i.role === "sheet")?.version;
      if (sheet) {
        asset.candidates.push(sheet);
        asset.approvedId = sheet.id;
        asset.status = "approved";
      }
      member.uploads = imgs.filter((i) => i.role === "upload").map((i) => i.version);
      member.templateRef = ref;
      addLog(s, "user", `${member.name} aggiornato dal template (v${from} → v${t.version})`);
    });
  } else {
    await useTemplate(storyId, t.id);
  }
  return { from, to: t.version };
}
