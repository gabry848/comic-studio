/**
 * Cosa scrive ogni tool dell'agent: le sezioni della storia o del progetto che
 * modifica (le stesse della web app). Serve alle sessioni di lavoro, che bloccano
 * per sezione, e dice ai client esterni quali tool sono di sola lettura.
 * Ogni tool deve stare qui: un test controlla che nessuno manchi.
 *
 * I personaggi, gli ambienti, gli oggetti e gli stili di una storia collegata alla
 * Bibbia del progetto si propagano a tutte le storie collegate: questo lo risolve
 * chi prende il lock, qui si dice solo cosa tocca il tool.
 */

export const STORY_SECTIONS = ["characters", "locations", "props", "style", "narrative", "plot", "storyboard", "production", "reader"] as const;
export type StorySection = (typeof STORY_SECTIONS)[number];

export type WriteTarget =
  | { storyId: string; section: StorySection | "all" }
  | { projectId: string; section: "info" | "bible" | "all" }
  | { shared: "library" | "trash" };

interface Ctx {
  /** progetto aperto (chat della web app) o della sessione di lavoro */
  projectId?: string;
}

/** "read" = sola lettura; altrimenti le sezioni scritte, dagli argomenti della chiamata ([] = crea qualcosa di nuovo). */
type Writes = "read" | ((a: any, ctx: Ctx) => WriteTarget[]);

const KIND_SECTION: Record<string, StorySection> = {
  character: "characters",
  location: "locations",
  prop: "props",
  style: "style",
  narrative: "narrative",
};

const story =
  (...sections: StorySection[]): Writes =>
  (a) =>
    sections.map((section) => ({ storyId: a.storyId, section }));

const byKind: Writes = (a) => [{ storyId: a.storyId, section: KIND_SECTION[a.kind] ?? "all" }];

const project = (pid: string | undefined, section: "info" | "bible" | "all"): WriteTarget[] => (pid ? [{ projectId: pid, section }] : []);

/** Copertina: della storia (sezione lettura ed export) o del progetto. */
const cover: Writes = (a, ctx) => ((a.target ?? "story") === "project" ? project(a.projectId ?? ctx.projectId, "info") : a.storyId ? [{ storyId: a.storyId, section: "reader" }] : []);

export const WRITES: Record<string, Writes> = {
  // progetti e storie
  project_list: "read",
  project_create: () => [],
  project_update: (a, ctx) => project(a.projectId ?? ctx.projectId, "info"),
  project_trash: (a) => project(a.projectId, "all"),
  story_list: "read",
  story_get: "read",
  story_create: (a, ctx) => project(a.projectId ?? ctx.projectId, "info"),
  story_update: (a) => {
    const out: WriteTarget[] = [];
    if (a.style) out.push({ storyId: a.storyId, section: "style" });
    if (["title", "phase", "preferences", "readingDirection", "synopsis", "note"].some((k) => a[k] !== undefined)) out.push({ storyId: a.storyId, section: "plot" });
    return out;
  },
  story_trash: (a) => [{ storyId: a.storyId, section: "all" }],
  trash_list: "read",
  trash_restore: () => [{ shared: "trash" }],

  // soggetti, scene e sceneggiatura
  pitches_add: story("plot"),
  pitches_review: story("plot"),
  pitch_update: story("plot"),
  pitch_select: story("plot"),
  scenes_save: story("plot"),
  script_save: story("plot", "storyboard"),

  // personaggi, ambienti e oggetti
  cast_upsert: (a) => [
    ...(a.characters?.length ? [{ storyId: a.storyId, section: "characters" as const }] : []),
    ...(a.locations?.length ? [{ storyId: a.storyId, section: "locations" as const }] : []),
    ...(a.props?.length ? [{ storyId: a.storyId, section: "props" as const }] : []),
  ],
  cast_remove: byKind,
  design_generate: (a) => {
    const ids = { characters: a.characterIds, locations: a.locationIds, props: a.propIds };
    const chosen = (Object.keys(ids) as (keyof typeof ids)[]).filter((k) => ids[k]?.length);
    // senza id disegna tutto quello che manca
    return (chosen.length ? chosen : (["characters", "locations", "props"] as const)).map((section) => ({ storyId: a.storyId, section }));
  },
  design_approve: byKind,
  upload_use: byKind,
  reference_add: byKind,
  location_view_upsert: story("locations"),
  location_view_remove: story("locations"),
  location_view_generate: story("locations"),
  outfit_upsert: story("characters"),
  outfit_remove: story("characters"),
  outfit_generate: story("characters"),
  outfit_make_default: story("characters"),

  // stile grafico e narrativo
  style_preset_apply: story("style"),
  style_samples_generate: story("style"),
  style_sample_approve: story("style"),
  style_inherit: (a) => [{ storyId: a.storyId, section: KIND_SECTION[a.what] ?? "all" }],
  narrative_style_set: story("narrative"),
  narrative_image_generate: story("narrative"),
  narrative_preset_apply: story("narrative"),
  narrative_test_save: story("narrative"),
  narrative_test_analysis: story("narrative"),

  // storyboard e produzione
  panel_update: story("storyboard"),
  layout_templates: "read",
  layout_apply: story("storyboard"),
  thumbnails_generate: story("storyboard"),
  production_start: story("production"),
  production_status: "read",
  production_cancel: story("production"),
  panel_regenerate: story("production"),
  panel_review: story("production"),
  page_sheet_generate: story("production"),
  page_sheet_use: story("production"),
  outdated_list: "read",
  outdated_update: (a) => {
    const kinds = new Set<string>((a.items ?? []).map((i: { kind: string }) => i.kind));
    const all = !kinds.size;
    const sections = new Set<StorySection>();
    for (const k of ["character", "location", "prop"]) if (all || kinds.has(k)) sections.add(KIND_SECTION[k]!);
    if (all || kinds.has("thumb")) sections.add("storyboard");
    if (all || kinds.has("panel")) sections.add("production");
    return [...sections].map((section) => ({ storyId: a.storyId, section }));
  },
  image_view: "read",

  // lettura, export e copertine
  pages_render: story("reader"),
  story_export: story("reader"),
  cover_generate: cover,
  cover_approve: cover,
  cover_set_image: cover,
  cover_view: "read",

  // Bibbia del progetto
  project_bible: "read",
  project_use: byKind,
  project_promote: byKind,
  project_keep_local: byKind,
  project_import: (a, ctx) => project(a.projectId ?? ctx.projectId, "bible"),
  project_attach_story: story("characters", "locations", "props", "style", "narrative"),

  // libreria comune
  library_list: "read",
  library_publish: () => [{ shared: "library" }],
  library_use: (a) => [{ storyId: a.storyId, section: "all" }],
  library_update: byKind,

  // altro
  budget_status: "read",
  guide_read: "read",
  // le scritture dei sub-agent passano dai loro tool, controllati uno per uno
  delegate: "read",
  gate: "read",
};

/** Sezioni che la chiamata scrive; [] se crea solo cose nuove, undefined se il tool è di sola lettura. */
export function writesOf(name: string, args: unknown, ctx: Ctx = {}): WriteTarget[] | undefined {
  const w = WRITES[name];
  if (w === undefined) throw new Error(`Tool non classificato in writes.ts: ${name}`);
  return w === "read" ? undefined : w(args ?? {}, ctx);
}

export const isReadOnly = (name: string) => WRITES[name] === "read";
