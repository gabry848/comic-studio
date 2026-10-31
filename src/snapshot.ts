import { outdatedOf } from "./deps.js";
import { jobSummary } from "./jobs.js";
import { panelsOfPage } from "./layout.js";
import { mainOutfitFor, outfitImageFor, selectedVersion, usableImage } from "./prompts.js";
import type { Story } from "./schemas.js";

/**
 * Viste compatte della Bibbia: una per il modello (testo essenziale, niente
 * prompt lunghi) e una per i widget (struttura + riferimenti alle immagini).
 */

export type Section = "overview" | "pitches" | "cast" | "script" | "production" | "log" | "narrative";

export function storyForModel(story: Story, sections: Section[]): Record<string, unknown> {
  const out: Record<string, unknown> = { id: story.id, title: story.title, phase: story.phase };
  // immagini rimaste indietro rispetto a stile, personaggi, luoghi o sceneggiatura
  const outdated = sections.includes("cast") || sections.includes("script") ? outdatedOf(story) : undefined;
  const why = (item?: { reasons: { text: string }[]; first?: string[] }) =>
    item ? { reasons: item.reasons.map((r) => r.text), first: item.first } : undefined;
  if (sections.includes("overview")) {
    const pitch = story.pitches.find((p) => p.id === story.selectedPitchId);
    Object.assign(out, {
      request: story.request,
      language: story.language,
      preferences: story.preferences,
      style: story.style,
      readingDirection: story.readingDirection,
      selectedPitch: pitch ? { id: pitch.id, title: pitch.title, logline: pitch.logline } : undefined,
      synopsis: story.synopsis,
      counts: {
        pitches: story.pitches.length,
        characters: story.characters.length,
        locations: story.locations.length,
        pages: story.pages.length,
        panels: story.panels.length,
      },
      cover: {
        status: story.cover.status,
        approvedId: story.cover.approvedId,
        candidates: story.cover.candidates.map((v) => v.id),
        error: story.cover.error,
      },
    });
  }
  if (sections.includes("pitches")) {
    out.pitches = story.pitches.map((p) => ({ ...p, selected: p.id === story.selectedPitchId }));
  }
  if (sections.includes("cast")) {
    out.characters = story.characters.map((c) => ({
      id: c.id,
      name: c.name,
      role: c.role,
      description: c.description,
      visual: c.visual,
      outfit: c.outfit,
      personality: c.personality,
      voice: c.voice,
      sheet: {
        status: c.sheet.status,
        approvedId: c.sheet.approvedId,
        candidates: c.sheet.candidates.map((v) => v.id),
        error: c.sheet.error,
      },
      uploads: c.uploads.length ? c.uploads.map((u) => u.id) : undefined,
      templateRef: c.templateRef,
      outfits: c.outfits.length
        ? c.outfits
            .filter((o) => !o.baseOf || o.baseOf === usableImage(c.sheet)?.id)
            .map((o) => ({
              id: o.id,
              name: o.name,
              description: o.description,
              visual: o.visual,
              scope: o.baseOf ? "vestito di base della versione attuale" : o.scope === "version" ? `solo versioni ${o.sheetIds.join(", ")}` : "tutte le versioni",
              image: outfitImageFor(o, usableImage(c.sheet)?.id) ? "disegnato per la versione attuale" : o.image.status,
              main: o.id === mainOutfitFor(c, usableImage(c.sheet)?.id)?.id || undefined,
            }))
        : undefined,
      outdated: why(outdated?.characters[c.id]),
    }));
    out.locations = story.locations.map((l) => ({
      id: l.id,
      name: l.name,
      description: l.description,
      visual: l.visual,
      image: {
        status: l.image.status,
        approvedId: l.image.approvedId,
        candidates: l.image.candidates.map((v) => v.id),
        error: l.image.error,
      },
      uploads: l.uploads.length ? l.uploads.map((u) => u.id) : undefined,
      views: l.views.length
        ? l.views.map((v) => ({
            id: v.id,
            name: v.name,
            description: v.description || undefined,
            visual: v.visual || undefined,
            image: v.image.status,
            approvedId: v.image.approvedId,
            versions: v.image.candidates.length,
            uploaded: v.image.candidates.some((c) => c.engine === "upload") || undefined,
            error: v.image.error,
          }))
        : undefined,
      templateRef: l.templateRef,
      outdated: why(outdated?.locations[l.id]),
    }));
  }
  if (sections.includes("script")) {
    out.scenes = story.scenes;
    out.pages = story.pages.map((pg) => ({
      number: pg.number,
      templateId: pg.templateId,
      useSheet: pg.useSheet,
      panels: panelsOfPage(story, pg.number).map((p) => ({
        id: p.id,
        index: p.index,
        size: p.size,
        shot: p.shot,
        description: p.description,
        beat: p.beat || undefined,
        sceneId: p.sceneId,
        characters: p.characters,
        locationId: p.locationId,
        locationViewId: p.locationViewId,
        lighting: p.lighting,
        mood: p.mood,
        freeSpace: p.freeSpace,
        balloons: p.balloons,
        extraPrompt: p.extraPrompt || undefined,
        status: p.status,
        versions: p.versions.length,
        selectedVersionId: p.selectedVersionId,
        qa: p.qa,
        error: p.error,
        outdated: why(outdated?.panels[p.id]),
        thumbOutdated: why(outdated?.thumbs[p.id]),
      })),
    }));
  }
  if (sections.includes("production")) {
    out.production = productionSummary(story);
  }
  if (sections.includes("narrative")) {
    out.narrativeStyle = story.narrativeStyle;
    out.styleTests = story.styleTests.slice(-5).map((t) => ({ id: t.id, prompt: t.prompt, output: t.output, analysis: t.analysis || undefined }));
    out.styleSamples = {
      status: story.styleSamples.status,
      approvedId: story.styleSamples.approvedId,
      candidates: story.styleSamples.candidates.map((v) => v.id),
    };
    out.templateRefs = story.templateRefs;
  }
  if (sections.includes("log")) out.log = story.log.slice(-25);
  return out;
}

export function productionSummary(story: Story) {
  const count = (s: string) => story.panels.filter((p) => p.status === s).length;
  return {
    panels: story.panels.length,
    draft: count("draft"),
    queued: count("queued"),
    generating: count("generating"),
    review: count("review"),
    approved: count("approved"),
    failed: count("failed"),
    toReview: story.panels.filter((p) => p.status === "review").map((p) => p.id),
    failures: story.panels.filter((p) => p.status === "failed").map((p) => ({ id: p.id, error: p.error })),
    jobs: jobSummary(story.id),
  };
}

/** Dati per i widget: niente immagini inline, solo i percorsi da chiedere a ui_image. */
export function storyForView(story: Story) {
  return {
    id: story.id,
    title: story.title,
    phase: story.phase,
    readingDirection: story.readingDirection,
    selectedPitchId: story.selectedPitchId ?? null,
    pageFormat: story.pageFormat,
    style: story.style ? { name: story.style.name, kind: story.style.kind } : null,
    pitches: story.pitches.map((p) => ({
      id: p.id,
      title: p.title,
      logline: p.logline,
      premise: p.premise,
      setting: p.setting,
      genre: p.genre,
      tone: p.tone,
      styleSuggestion: p.styleSuggestion,
      twist: p.twist,
      cast: p.cast,
      review: p.review ?? null,
    })),
    characters: story.characters.map((c) => ({
      id: c.id,
      name: c.name,
      role: c.role,
      visual: c.visual,
      outfit: c.outfit,
      status: c.sheet.status,
      approvedId: c.sheet.approvedId ?? null,
      error: c.sheet.error ?? null,
      candidates: c.sheet.candidates.map((v) => ({ id: v.id, file: v.file })),
    })),
    locations: story.locations.map((l) => ({
      id: l.id,
      name: l.name,
      visual: l.visual,
      status: l.image.status,
      approvedId: l.image.approvedId ?? null,
      error: l.image.error ?? null,
      candidates: l.image.candidates.map((v) => ({ id: v.id, file: v.file })),
    })),
    pages: story.pages.map((pg) => ({
      number: pg.number,
      templateId: pg.templateId ?? null,
      rendered: pg.rendered ?? null,
      renderedAt: pg.renderedAt ?? null,
      sheet: pg.sheet ? pg.sheet.file : null,
      useSheet: pg.useSheet,
      panels: panelsOfPage(story, pg.number).map((p) => {
        const v = selectedVersion(p);
        return {
          id: p.id,
          index: p.index,
          size: p.size,
          shot: p.shot,
          description: p.description,
          sceneId: p.sceneId ?? null,
          status: p.status,
          error: p.error ?? null,
          qa: p.qa ?? null,
          slot: pg.slots[p.id] ?? null,
          image: v ? v.file : null,
          thumb: p.thumb ? p.thumb.file : null,
          versions: p.versions.map((x) => ({ id: x.id, file: x.file, costUsd: x.costUsd })),
          selectedVersionId: p.selectedVersionId ?? null,
          balloons: p.balloons.map((b) => ({ type: b.type, text: b.text, speakerId: b.speakerId ?? null })),
          characters: p.characters.map((c) => c.characterId),
        };
      }),
    })),
    scenes: story.scenes,
    production: productionSummary(story),
    updatedAt: story.updatedAt,
  };
}

export type ViewStory = ReturnType<typeof storyForView>;

export { usableImage };
