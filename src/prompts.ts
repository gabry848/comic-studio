import { panelsOfPage, slotOf } from "./layout.js";
import type { Character, CoverSpec, ImageVersion, Location, LocationView, Outfit, Panel, Rect, Scene, ScreenFacing, Story, TimeOfDay } from "./schemas.js";

/**
 * Costruzione dei "pacchetti" di generazione: prompt dettagliato in inglese
 * (i modelli d'immagine rendono meglio) + elenco ordinato dei riferimenti.
 * I dialoghi NON finiscono nel prompt: il lettering è fatto dopo, via codice.
 */

export interface RefSpec {
  label: string;
  file: string;
}

export interface GenPackage {
  prompt: string;
  refs: RefSpec[];
  /**
   * Da cosa dipende l'immagine (chiave → valore): solo ciò che entra nel prompt
   * o nei riferimenti, così una nota per l'autore non la fa invecchiare. Vedi deps.ts.
   */
  deps?: Record<string, unknown>;
}

/** Recitazione credibile: il modello tende al sorriso generico e alle smorfie. */
const ACTING_RULE =
  "ACTING: natural, believable, restrained acting as in a grounded film. Each face shows exactly the described expression, with matching eyes, brows, mouth and posture; no default smiles, no exaggerated mugging, no identical expressions on different characters. Eyelines go where the scene says; nobody looks at the camera unless stated.";

/** Recitazione delle vignette d'azione (con segni di movimento): pose piene, non trattenute. */
const ACTION_ACTING_RULE =
  "ACTING: dynamic full-body action caught at its peak: committed poses with a clear line of action, weight and momentum, hair and clothes following the movement. Each face shows exactly the described expression; eyelines go where the scene says; nobody looks at the camera unless stated.";

/**
 * Come si disegnano i segni di movimento: dietro chi si muove, lungo la strada
 * che ha fatto, in inchiostro nero. Il modello tende a strisce bianche luminose
 * sopra le figure, che sembrano luce e non movimento.
 */
const MOTION_RULE =
  "Draw them as a professional comic inker would, in black ink with the same pen as the outlines: never white, glowing, airbrushed or blurred streaks. Motion lines sit BEHIND the moving body or object: they start at its trailing edge and run back along the path it came from, parallel to that path (curved when the path curves), 3-7 thin tapered strokes of different lengths with small gaps, close to the mover. Never draw them in front of the mover, across faces, or across the whole panel; the moving figure itself stays sharp and clean. An impact is a small spiky burst exactly at the point of contact with a few short radiating strokes. Shake lines are 2-3 short curved strokes on each side of the trembling object. Freeze the peak instant of the movement.";

/** Voci di "avoid" che vietano il testo: con il lettering del modello contraddicono nuvolette ed effetti sonori. */
const TEXT_AVOID = /^(any )?(text|texts|lettering|letters|words|writing|speech bubbles?|speech balloons?|balloons?|captions?|sound effects?|onomatopoeias?)$/i;

/** Viste del luogo in più passate a una vignetta, oltre a quella scelta e all'immagine principale. */
const MAX_EXTRA_VIEWS = 2;

/** Direzione sullo schermo: il modello tende a mettere tutti di fronte al lettore. */
const FACING_WORDS: Record<ScreenFacing, string> = {
  left: "turned toward the left edge of the frame (profile or three-quarter view)",
  right: "turned toward the right edge of the frame (profile or three-quarter view)",
  front: "facing the viewer",
  back: "seen from behind, facing into the picture",
};

/** Mappa della scena: stessa geografia in ogni vignetta, sguardi e colpi verso il bersaglio. */
function stagingLine(scene: Scene | undefined): string {
  return scene?.staging
    ? `STAGING (the screen geography of this scene, identical in every panel; left and right as the reader sees the page): ${scene.staging} Gazes, aimed weapons and movement point toward where this places their target; nobody faces or shoots the wrong way.`
    : "";
}

const NO_TEXT_RULE =
  "Draw NO text of any kind: no letters, no speech balloons, no captions, no sound-effect lettering, no panel borders or frames, no signatures, no watermarks.";

export function approvedImage(asset: { candidates: ImageVersion[]; approvedId?: string }): ImageVersion | undefined {
  if (asset.approvedId) return asset.candidates.find((c) => c.id === asset.approvedId);
  return undefined;
}

/** Immagine di riferimento utilizzabile: approvata o, in mancanza, la prima pronta. */
export function usableImage(asset: { candidates: ImageVersion[]; approvedId?: string }): ImageVersion | undefined {
  return approvedImage(asset) ?? asset.candidates[0];
}

/** Immagine del vestito disegnata sulla versione indicata della model sheet (la più recente). */
export function outfitImageFor(o: Outfit, sheetId: string | undefined): ImageVersion | undefined {
  return sheetId ? [...o.image.candidates].reverse().find((v) => v.basedOn === sheetId) : undefined;
}

/** Vestito di base di una versione della model sheet: quello con cui è disegnata. */
export function baseOutfitOf(c: Character, sheetId: string | undefined): Outfit | undefined {
  return sheetId ? c.outfits.find((o) => o.baseOf === sheetId) : undefined;
}

/** Vestito principale di una versione: quello scelto dall'autore, altrimenti quello di base. */
export function mainOutfitFor(c: Character, sheetId: string | undefined): Outfit | undefined {
  if (!sheetId) return undefined;
  return c.outfits.find((o) => o.id === c.mainOutfits[sheetId]) ?? baseOutfitOf(c, sheetId);
}

export function selectedVersion(panel: Panel): ImageVersion | undefined {
  return panel.versions.find((v) => v.id === panel.selectedVersionId) ?? panel.versions.at(-1);
}

/** La parte dello stile grafico che finisce nei prompt (vedi styleBlock). */
function styleDep(story: Story) {
  const s = story.style;
  return s ? { basePrompt: s.basePrompt, palette: s.palette, avoid: s.avoid } : undefined;
}

function styleBlock(story: Story, lettered = false): string {
  const s = story.style;
  if (!s) return "STYLE: expressive modern comic book art, clean inks, flat colors.";
  const avoid = lettered
    ? s.avoid
        .split(",")
        .map((x) => x.trim())
        .filter((x) => x && !TEXT_AVOID.test(x))
        .join(", ")
    : s.avoid;
  return [
    `STYLE: ${s.basePrompt}`,
    s.palette ? `Palette: ${s.palette}.` : "",
    avoid ? `Avoid: ${avoid}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function clothesOf(c: Character, outfit?: Outfit): string {
  return outfit ? outfit.visual || outfit.description || outfit.name : c.outfit;
}

function charLine(c: Character, outfit?: Outfit): string {
  const clothes = clothesOf(c, outfit);
  return `${c.name}: ${c.visual}${clothes ? ` Outfit: ${clothes}.` : ""}`;
}

function aspectWord(w: number, h: number): string {
  const a = w / h;
  if (a > 1.6) return "very wide horizontal";
  if (a > 1.15) return "horizontal";
  if (a < 0.62) return "tall vertical";
  if (a < 0.87) return "vertical";
  return "square-ish";
}

/** Luce di base per ogni momento della giornata: tiene coerenti le vignette della stessa scena. */
const TIME_LIGHT: Record<TimeOfDay, string> = {
  dawn: "dawn, pale cool light, soft long shadows, low sun just above the horizon",
  morning: "morning, fresh clear daylight, crisp soft shadows",
  midday: "midday, bright overhead sunlight, short hard shadows",
  afternoon: "afternoon, warm natural daylight",
  "golden-hour": "golden hour, low warm sunlight, long shadows, glowing highlights",
  evening: "evening blue hour, fading dusk sky, first artificial lights switched on",
  night: "night, dark sky, light only from artificial sources (street lamps, windows, interior lights), deep shadows",
};

export function sceneOf(story: Story, panel: Panel): Scene | undefined {
  return panel.sceneId ? story.scenes.find((sc) => sc.id === panel.sceneId) : undefined;
}

/** Vignetta precedente in ordine di lettura (stessa tavola o tavola prima). */
export function previousPanel(story: Story, panel: Panel): Panel | undefined {
  const ordered = [...story.panels].sort((a, b) => a.page - b.page || a.index - b.index);
  const i = ordered.findIndex((p) => p.id === panel.id);
  return i > 0 ? ordered[i - 1] : undefined;
}

export function panelPackage(
  story: Story,
  panel: Panel,
  opts: { withRefs: boolean; maxRefs?: number; width: number; height: number; lettering?: "none" | "model" },
): GenPackage {
  const modelLettering = opts.lettering === "model" && panel.balloons.length > 0;
  const refs: RefSpec[] = [];
  const refNotes: string[] = [];
  const maxRefs = opts.maxRefs ?? 6;
  const scene = sceneOf(story, panel);
  const location: Location | undefined = story.locations.find((l) => l.id === (panel.locationId ?? scene?.locationId));
  const castLines: string[] = [];
  // la vignetta precedente (continuità) non conta: ridisegnarne una farebbe invecchiare tutte quelle dopo
  const deps: Record<string, unknown> = {
    style: styleDep(story),
    format: aspectWord(opts.width, opts.height),
    panel: {
      shot: panel.shot,
      description: panel.description,
      beat: panel.beat,
      characters: panel.characters,
      lighting: panel.lighting,
      mood: panel.mood,
      // solo se c'è: le vignette di prima non devono risultare cambiate
      ...(panel.motion ? { motion: panel.motion } : {}),
      extraPrompt: panel.extraPrompt,
      freeSpace: modelLettering ? undefined : panel.freeSpace,
    },
    balloons: modelLettering ? panel.balloons : undefined,
  };
  // staging solo se c'è: le scene di prima non devono risultare cambiate
  if (scene) deps[`s:${scene.id}`] = { time: scene.time, weather: scene.weather, notes: scene.notes, ...(scene.staging ? { staging: scene.staging } : {}) };

  // da sinistra a destra: chi parla per primo sta a sinistra, e le nuvolette seguono
  const rank = { left: 0, foreground: 1, center: 2, right: 3, background: 4 } as const;
  for (const pc of [...panel.characters].sort((a, b) => rank[a.position] - rank[b.position])) {
    const c = story.characters.find((x) => x.id === pc.characterId);
    if (!c) continue;
    const sheetId = usableImage(c.sheet)?.id;
    // vestito della vignetta, poi quello della scena, poi il principale; quello di base è già nella model sheet
    const main = mainOutfitFor(c, sheetId);
    const chosenId = pc.outfitId ?? scene?.outfits[c.id];
    const chosen = chosenId ? c.outfits.find((o) => o.id === chosenId) : undefined;
    const outfit = chosen ?? (main && !main.baseOf ? main : undefined);
    const outfitImg = outfit ? (outfitImageFor(outfit, sheetId) ?? usableImage(outfit.image)) : undefined;
    const img = outfitImg ?? usableImage(c.sheet);
    deps[`c:${c.id}`] = { name: c.name, visual: c.visual, clothes: clothesOf(c, outfit) };
    let refTag = "";
    if (opts.withRefs && c.role !== "extra" && img && refs.length < maxRefs) {
      refs.push({ label: outfitImg ? `${c.name} in "${outfit!.name}"` : `model sheet of ${c.name}`, file: img.file });
      deps[`c:${c.id}/ref`] = img.file;
      refTag = ` (see reference image ${refs.length})`;
      refNotes.push(
        outfitImg
          ? `- Reference image ${refs.length} shows ${c.name} wearing "${outfit!.name}": copy face, hairstyle, body type, skin tone and this outfit exactly. Use only the character, not the sheet layout or background.`
          : `- Reference image ${refs.length} is the character model sheet of ${c.name}: copy face, hairstyle, body type, skin tone and outfit exactly. Use only the character, not the sheet layout or background.`,
      );
    }
    const bits = [
      pc.action && `action: ${pc.action}`,
      pc.expression && `face and body language: ${pc.expression}`,
      pc.position && `position in frame: ${pc.position}`,
      pc.facing && `facing: ${FACING_WORDS[pc.facing]}`,
    ]
      .filter(Boolean)
      .join("; ");
    castLines.push(`- ${charLine(c, outfit)}${refTag}. In this panel → ${bits || "as described in the scene"}.`);
  }

  const locationRefsFrom = refs.length;
  if (opts.withRefs && location) {
    // la vista scelta per la vignetta viene prima; le altre, se c'è posto, spiegano com'è fatto lo spazio
    const chosen = location.views.find((v) => v.id === panel.locationViewId);
    const main = usableImage(location.image);
    if (chosen && refs.length < maxRefs) {
      const img = usableImage(chosen.image);
      if (img) {
        refs.push({ label: `location ${location.name}, ${chosen.name}`, file: img.file });
        refNotes.push(
          `- Reference image ${refs.length} shows the location "${location.name}" from the viewpoint "${chosen.name}", the closest to this panel: match its architecture, materials, colors and atmosphere, from the camera angle of this panel.`,
        );
      }
    }
    if (main && refs.length < maxRefs) {
      refs.push({ label: `location ${location.name}`, file: main.file });
      refNotes.push(
        `- Reference image ${refs.length} is the establishing concept of the location "${location.name}": match its architecture, materials, colors and atmosphere, seen from the camera angle of this panel.`,
      );
    }
    const others = location.views.filter((v) => v !== chosen).flatMap((v) => {
      const img = usableImage(v.image);
      return img ? [{ v, img }] : [];
    });
    for (const { v, img } of others.slice(0, MAX_EXTRA_VIEWS)) {
      if (refs.length >= maxRefs - 1) break; // un posto resta alla continuità
      refs.push({ label: `location ${location.name}, ${v.name}`, file: img.file });
      refNotes.push(`- Reference image ${refs.length} shows the same location from another viewpoint ("${v.name}"): use it only to understand the layout of the space.`);
    }
  }
  if (location) {
    deps[`l:${location.id}`] = { name: location.name, visual: location.visual };
    if (refs.length > locationRefsFrom) deps[`l:${location.id}/ref`] = refs.slice(locationRefsFrom).map((r) => r.file);
  }

  if (opts.withRefs && panel.continuity && refs.length < maxRefs) {
    const prev = previousPanel(story, panel);
    const prevImg = prev ? selectedVersion(prev) : undefined;
    // stesso luogo e stessa scena: un altro giorno nello stesso posto ha altri vestiti e altra luce
    const sameScene = !panel.sceneId || !prev?.sceneId || prev.sceneId === panel.sceneId;
    if (prev && prevImg && prev.locationId && prev.locationId === panel.locationId && sameScene) {
      refs.push({ label: "previous panel", file: prevImg.file });
      refNotes.push(
        `- Reference image ${refs.length} is the PREVIOUS panel of the story: keep continuity of setting, lighting, props and clothing, but create a NEW composition for this moment. Ignore any speech balloons or text in it: do not copy them.`,
      );
    }
  }

  const lines = [
    "Create ONE single comic book panel illustration (not a page, not multiple panels).",
    styleBlock(story, modelLettering),
    `FORMAT: ${aspectWord(opts.width, opts.height)} frame, ${opts.width}x${opts.height}. Camera / shot: ${panel.shot || "medium shot"}.`,
    panel.beat ? `STORY BEAT (the one moment of this panel and what the reader must feel or notice): ${panel.beat}` : "",
    refNotes.length ? `REFERENCE IMAGES:\n${refNotes.join("\n")}` : "",
    location ? `SETTING: ${location.name} — ${location.visual}` : "",
    scene ? `TIME: ${TIME_LIGHT[scene.time]}.${scene.weather ? ` Weather: ${scene.weather}.` : ""}` : "",
    [panel.lighting && `Lighting: ${panel.lighting}.`, panel.mood && `Mood: ${panel.mood}.`].filter(Boolean).join(" "),
    scene?.notes ? `CONTINUITY: ${scene.notes}` : "",
    stagingLine(scene),
    castLines.length
      ? `CHARACTERS IN THIS PANEL, left to right (exactly these, nobody else in the foreground):\n${castLines.join("\n")}`
      : "No named characters in this panel.",
    `SCENE: ${panel.description}`,
    panel.motion
      ? `MOTION MARKS: ${panel.motion}. ${MOTION_RULE}`
      : "",
    castLines.length ? (panel.motion ? ACTION_ACTING_RULE : ACTING_RULE) : "",
    panel.extraPrompt ? `NOTES: ${panel.extraPrompt}` : "",
    modelLettering
      ? panelLetteringBlock(story, panel)
      : panel.freeSpace
        ? `COMPOSITION: keep a calm, uncluttered area in the ${panel.freeSpace.replace("-", " ")} of the frame (sky, wall, shadow) where speech balloons will be placed later; no important faces or action there.`
        : "",
    modelLettering
      ? "RULES: no other text besides the lettering above, no signatures, no watermarks, no panel border. Keep every character identical to their reference."
      : `RULES: ${NO_TEXT_RULE} Keep every character identical to their reference.`,
  ];
  return { prompt: lines.filter(Boolean).join("\n"), refs, deps };
}

const ANCHOR_WORDS: Record<string, string> = {
  "top-left": "upper left",
  top: "top center",
  "top-right": "upper right",
  left: "left side",
  center: "center",
  right: "right side",
  "bottom-left": "lower left",
  bottom: "bottom center",
  "bottom-right": "lower right",
};

/**
 * Lettering disegnato dal modello dentro la vignetta: nuvolette, pensieri,
 * didascalie ed effetti sonori con il testo esatto, composti insieme all'arte
 * così non coprono i personaggi.
 */
export function panelLetteringBlock(story: Story, panel: Panel): string {
  const lang = story.language === "it" ? "Italian" : story.language;
  const items = panel.balloons.map((b, i) => {
    const who = story.characters.find((c) => c.id === b.speakerId)?.name;
    const where = b.anchor ? ` (preferably in the ${ANCHOR_WORDS[b.anchor] ?? b.anchor} area)` : "";
    const kind: Record<string, string> = {
      speech: `SPEECH balloon spoken by ${who ?? "the character"}, tail pointing to ${who ?? "the speaker"}'s mouth`,
      thought: `THOUGHT balloon of ${who ?? "the character"}: fluffy cloud shape with a trail of 2-3 small circles leading to ${who ?? "the character"}'s head, no pointed tail`,
      shout: `SHOUTED balloon from ${who ?? "the character"}: jagged spiky outline, bold larger letters, tail to the mouth`,
      whisper: `WHISPERED balloon from ${who ?? "the character"}: dashed outline, smaller letters, tail to the mouth`,
      caption: "CAPTION box: rectangle with pale yellow fill and thin black border, tucked into a corner, no tail",
      sfx: "SOUND EFFECT: big hand-drawn stylized letters integrated in the artwork, no balloon",
    };
    return `${i + 1}. ${kind[b.type] ?? kind.speech}${where}: «${b.text}»`;
  });
  return [
    "LETTERING — draw it inside the image as a professional comic letterer would:",
    `- Clean hand-lettered comic font, UPPERCASE, black, evenly spaced, perfectly spelled ${lang} with correct accents. Use EXACTLY the text given, nothing else.`,
    "- Balloons are crisp white shapes with a thin black outline, sized snugly around the text with comfortable padding.",
    "- Compose the picture WITH the lettering: place balloons in empty areas (sky, walls, background) and NEVER over faces, eyes, hands or the key action. Keep every balloon fully inside the frame.",
    "- Reading order left-to-right, top-to-bottom must follow the numbered order below; each tail must clearly point to the right speaker.",
    `- Exactly ${items.length} lettering element${items.length === 1 ? "" : "s"} in the whole panel: never add other balloons, captions, words or sound effects.`,
    ...items,
  ].join("\n");
}

export function characterSheetPrompt(story: Story, c: Character): string {
  return [
    `Character model sheet for a comic book: ${c.name}.`,
    `APPEARANCE: ${c.visual}`,
    c.outfit ? `OUTFIT: ${c.outfit}` : "",
    c.personality ? `PERSONALITY (show it through posture and expressions): ${c.personality}` : "",
    "LAYOUT: on a plain light-grey background show the SAME character several times: full-body front view, full-body three-quarter view, full-body side profile, full-body back view, and a row of three head close-ups (neutral, joyful, angry). Identical proportions, colors and details in every view. Even, neutral studio lighting.",
    styleBlock(story),
    `RULES: ${NO_TEXT_RULE}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function locationPrompt(story: Story, l: Location): string {
  return [
    `Establishing concept art for a comic book location: ${l.name}.`,
    `DESCRIPTION: ${l.visual}`,
    "Wide shot with rich environmental detail, readable layout of the space, no people. It will be used as a reference for later panels.",
    styleBlock(story),
    `RULES: ${NO_TEXT_RULE}`,
  ].join("\n");
}

/** Massimo di immagini dell'autore passate come riferimento a una model sheet o a un luogo. */
const MAX_UPLOAD_REFS = 4;

function uploadRefs(uploads: ImageVersion[], label: string): RefSpec[] {
  return uploads.slice(-MAX_UPLOAD_REFS).map((u) => ({ label, file: u.file }));
}

const refWords = (n: number) => (n === 1 ? "reference image 1" : `reference images 1-${n}`);

/**
 * Riferimenti d'identità di un personaggio: la model sheet attuale (se c'è) e le
 * immagini dell'autore. Servono a ridisegnarlo con abiti diversi senza cambiarlo.
 */
function identityRefs(c: Character, sheet = usableImage(c.sheet)): RefSpec[] {
  const uploads = uploadRefs(c.uploads, `author reference of ${c.name}`);
  return sheet ? [{ label: `model sheet of ${c.name}`, file: sheet.file }, ...uploads.slice(-(MAX_UPLOAD_REFS - 1))] : uploads;
}

function identityLine(c: Character, refs: RefSpec[]): string {
  const hasSheet = refs[0]?.label.startsWith("model sheet");
  const who = hasSheet
    ? `reference image 1 is the current model sheet of ${c.name}${refs.length > 1 ? `; ${refs.length === 2 ? "reference image 2 is" : `reference images 2-${refs.length} are`} the author's photos of the same person` : ""}`
    : `${refWords(refs.length)} show ${c.name} as provided by the author`;
  return `IDENTITY: ${who}. Keep exactly the same person: face, hair, skin tone, body type and proportions.`;
}

/**
 * Model sheet: con le immagini dell'autore l'identità viene da quelle e il testo
 * resta secondario, altrimenti il modello segue la descrizione e ignora le foto.
 * keepIdentity: si parte dalla sheet attuale e cambia solo ciò che dicono le note (es. il vestito).
 */
export function characterSheetPackage(story: Story, c: Character, opts: { keepIdentity?: boolean } = {}): GenPackage {
  const base = characterSheetPrompt(story, c);
  // la sheet attuale passata con keepIdentity è solo il punto di partenza: non è una dipendenza
  const deps = { style: styleDep(story), char: { name: c.name, visual: c.visual, outfit: c.outfit, personality: c.personality }, uploads: c.uploads.map((u) => u.file) };
  if (opts.keepIdentity && usableImage(c.sheet)) {
    const refs = identityRefs(c);
    const [first, ...rest] = base.split("\n");
    const identity = `${identityLine(c, refs)} Change ONLY what the written notes describe differently from reference image 1 (for example the outfit).`;
    return { prompt: [first, identity, ...rest].join("\n"), refs, deps };
  }
  const refs = uploadRefs(c.uploads, `author reference of ${c.name}`);
  if (!refs.length) return { prompt: base, refs, deps };
  const [first, ...rest] = base.split("\n");
  const identity = [
    `IDENTITY: ${c.name} is the person shown in ${refWords(refs.length)} (photos or drawings provided by the author).`,
    "Reproduce faithfully: face shape, eyes, nose, mouth, eyebrows, skin tone, freckles or marks, apparent age, hair colour, length and texture, body type.",
    "Translate them into the STYLE below without changing who they are. The references always win over the written notes: use the notes only for what the references do not show (outfit, accessories, attitude).",
  ].join("\n");
  return { prompt: [first, identity, ...rest.map((l) => l.replace(/^APPEARANCE:/, "WRITTEN NOTES (secondary to the references):"))].join("\n"), refs, deps };
}

/** Scheda di un vestito del guardaroba: la stessa persona, solo con abiti diversi. */
/**
 * Il personaggio con un vestito, su una versione della model sheet. Il vestito
 * di base è quello che la sheet ha già addosso: si copia, non si inventa.
 */
export function outfitPackage(story: Story, c: Character, o: Outfit, sheet = usableImage(c.sheet)): GenPackage {
  const refs = identityRefs(c, sheet);
  const fromSheet = Boolean(o.baseOf && sheet);
  return {
    prompt: [
      `Outfit sheet for a comic book character: ${c.name} wearing "${o.name}".`,
      refs.length ? `${identityLine(c, refs)} ${fromSheet ? "Keep the clothes too." : "Only the clothes change."}` : `APPEARANCE: ${c.visual}`,
      fromSheet
        ? `OUTFIT: exactly the clothes worn in reference image 1, same garments, colours, shoes and accessories${o.visual ? ` (${o.visual})` : ""}.`
        : `OUTFIT: ${o.visual || o.description || o.name}`,
      "LAYOUT: on a plain light-grey background show the same character three times, full body: front view, three-quarter view, back view. Even, neutral studio lighting. Show the outfit clearly: fabrics, colours, shoes and accessories.",
      styleBlock(story),
      `RULES: ${NO_TEXT_RULE}`,
    ].join("\n"),
    refs,
  };
}

export function locationPackage(story: Story, l: Location): GenPackage {
  const refs = uploadRefs(l.uploads, `author reference of ${l.name}`);
  const base = locationPrompt(story, l);
  const deps = { style: styleDep(story), loc: { name: l.name, visual: l.visual }, uploads: l.uploads.map((u) => u.file) };
  if (!refs.length) return { prompt: base, refs, deps };
  const line = `REFERENCES: ${refWords(refs.length)} show this place as provided by the author: keep its layout, architecture, landmarks and colours, redrawn in the STYLE below. The references win over the written description.`;
  return { prompt: [base, line].join("\n"), refs, deps };
}

/**
 * Un'altra inquadratura del luogo: parte dall'immagine principale (stesso
 * posto, cambia solo il punto di vista) e, se l'autore ha caricato una foto di
 * questa vista, ridisegna quella nello stile della storia.
 */
export function locationViewPackage(story: Story, l: Location, v: LocationView): GenPackage {
  const refs: RefSpec[] = [];
  const notes: string[] = [];
  const main = usableImage(l.image);
  if (main) {
    refs.push({ label: `location ${l.name}`, file: main.file });
    notes.push(`- Reference image ${refs.length} is the establishing view of this place: keep architecture, materials, colours, landmarks and atmosphere identical. Only the camera position changes.`);
  }
  const photo = [...v.image.candidates].reverse().find((x) => x.engine === "upload");
  if (photo) {
    refs.push({ label: `author picture of ${l.name}, ${v.name}`, file: photo.file });
    notes.push(`- Reference image ${refs.length} is the author's picture of exactly this viewpoint: keep its framing and layout, redrawn in the STYLE below.`);
  }
  for (const u of uploadRefs(l.uploads, `author reference of ${l.name}`).slice(0, MAX_UPLOAD_REFS - refs.length)) {
    refs.push(u);
    notes.push(`- Reference image ${refs.length} is a picture of this place provided by the author.`);
  }
  return {
    prompt: [
      `Concept art for a comic book location: ${l.name}, seen from a different viewpoint — ${v.name}.`,
      `VIEWPOINT: ${v.visual || v.description || v.name}`,
      notes.length ? `REFERENCE IMAGES:\n${notes.join("\n")}` : "",
      `DESCRIPTION OF THE PLACE: ${l.visual}`,
      "Readable layout of the space with rich environmental detail, no people. It will be used as a reference for later panels set here.",
      styleBlock(story),
      `RULES: ${NO_TEXT_RULE}`,
    ]
      .filter(Boolean)
      .join("\n"),
    refs,
  };
}

/** Prova di stile: una scena di esempio disegnata con lo stile grafico della storia. */
export function styleSamplePrompt(story: Story, subject?: string): string {
  const scene =
    subject?.trim() ||
    (story.characters[0]
      ? `${story.characters[0].name} (${story.characters[0].visual}) in a typical moment of the story`
      : story.synopsis.slice(0, 300) || "a character walking through a lively street at dusk");
  return [
    "Single comic book panel used as a style test.",
    `SCENE: ${scene}`,
    styleBlock(story),
    `RULES: ${NO_TEXT_RULE}`,
  ].join("\n");
}

/** Aspetto comune delle card degli stili narrativi: quelle proposte (scripts/narrative-cards.ts) e quelle disegnate per uno stile della storia. */
export const NARRATIVE_CARD_BASE =
  "Vertical comic book card illustration, bold confident ink lines, rich colors with subtle halftone shading, strong silhouette and clear focal point, cinematic composition. Absolutely no text, no letters, no words, no speech bubbles, no captions, no logos, no signature.";

/** Immagine dello stile narrativo della storia: una scena (subject) che ne trasmette tono e atmosfera. */
export function narrativeImagePrompt(story: Story, subject?: string): string {
  const n = story.narrativeStyle;
  const traits = [n?.tone, n?.voice, n?.pacing].filter(Boolean).join("; ");
  const scene = subject?.trim() || `A scene that conveys this way of telling a story${n?.name ? ` («${n.name}»)` : ""}${traits ? `: ${traits}` : ""}.`;
  return `${NARRATIVE_CARD_BASE}\n\n${scene}`;
}

/** Riferimento di una copertina: dalla storia (cast, luoghi) o dalle immagini dell'utente, nella cartella del proprietario. */
export interface CoverRef extends RefSpec {
  from: "story" | "owner";
}

/**
 * Copertina di una storia o di un progetto. Con personaggi o immagini
 * dell'utente il modello li usa come riferimento; senza, la disegna da zero
 * dalla descrizione. `story` dà stile, cast e luoghi.
 */
export function coverPackage(input: { title: string; subtitle?: string; spec: CoverSpec; story?: Story }): { prompt: string; refs: CoverRef[] } {
  const { spec, story } = input;
  const refs: CoverRef[] = [];
  const lines: string[] = [];
  for (const id of spec.characterIds) {
    const c = story?.characters.find((x) => x.id === id);
    if (!c) continue;
    const img = usableImage(c.sheet) ?? c.uploads.at(-1);
    if (img && refs.length < MAX_UPLOAD_REFS + 2) {
      refs.push({ label: `model sheet of ${c.name}`, file: img.file, from: "story" });
      lines.push(`- ${charLine(c)} (reference image ${refs.length}: copy face, hair, body type and outfit exactly; use only the character, not the sheet layout).`);
    } else {
      lines.push(`- ${charLine(c)}`);
    }
  }
  const places: string[] = [];
  for (const id of spec.locationIds) {
    const l = story?.locations.find((x) => x.id === id);
    if (!l) continue;
    const img = usableImage(l.image);
    if (img && refs.length < MAX_UPLOAD_REFS + 3) {
      refs.push({ label: `location ${l.name}`, file: img.file, from: "story" });
      places.push(`${l.name}: ${l.visual} (reference image ${refs.length})`);
    } else {
      places.push(`${l.name}: ${l.visual}`);
    }
  }
  const first = refs.length + 1;
  for (const file of spec.refFiles.slice(-MAX_UPLOAD_REFS)) refs.push({ label: "author reference for the cover", file, from: "owner" });
  const userRefs = refs.length - first + 1;
  const scene = spec.brief.trim() || (lines.length ? "the characters in a dynamic, iconic pose that sums up the story" : input.subtitle || story?.synopsis.slice(0, 300) || input.title);
  return {
    prompt: [
      "Comic book front cover, tall vertical format, one striking full-bleed illustration (no panels, no page grid).",
      `SCENE: ${scene}`,
      input.subtitle ? `THE STORY: ${input.subtitle.slice(0, 400)}` : "",
      lines.length ? `CHARACTERS ON THE COVER:\n${lines.join("\n")}` : "",
      places.length ? `SETTING: ${places.join("; ")}` : "",
      userRefs > 0
        ? `AUTHOR REFERENCES: ${userRefs === 1 ? `reference image ${first} was` : `reference images ${first}-${refs.length} were`} provided by the author for this cover: follow them for composition, subjects and mood, redrawn in the STYLE below.`
        : "",
      "COMPOSITION: strong focal point, dramatic lighting, clear silhouette, readable at thumbnail size.",
      story ? styleBlock(story) : "STYLE: expressive modern comic book art, clean inks, bold flat colors.",
      spec.title
        ? `LETTERING: draw the title "${input.title}" once, as a bold comic book logo across the top third, spelled exactly like that. No other text, no fake publisher logos, no barcodes, no signatures.`
        : `RULES: ${NO_TEXT_RULE} Leave the top third calm enough for a title added later.`,
    ]
      .filter(Boolean)
      .join("\n"),
    refs,
  };
}

function slotWords(r: Rect, story: Story): string {
  const fmt = story.pageFormat;
  const cx = (r.x + r.w / 2) / fmt.width;
  const cy = (r.y + r.h / 2) / fmt.height;
  const fullW = r.w / (fmt.width - 2 * fmt.margin) > 0.9;
  const fullH = r.h / (fmt.height - 2 * fmt.margin) > 0.9;
  const v = cy < 0.36 ? "top" : cy > 0.64 ? "bottom" : "middle";
  const h = cx < 0.4 ? "left" : cx > 0.6 ? "right" : "center";
  const pctW = Math.round((r.w / (fmt.width - 2 * fmt.margin)) * 100);
  const pctH = Math.round((r.h / (fmt.height - 2 * fmt.margin)) * 100);
  const where = fullH && fullW ? "the whole page" : fullW ? `${v} row, full width` : fullH ? `${h} column, full height` : `${v} ${h}`;
  return `${where} (~${pctW}% wide, ~${pctH}% tall)`;
}

/** Prompt per generare l'intera tavola in un'unica immagine (modalità pagina, es. Sunburst). */
export function pageSheetPackage(
  story: Story,
  pageNumber: number,
  opts: { lettering: "none" | "model"; withRefs: boolean; width: number; height: number },
): GenPackage {
  const panels = panelsOfPage(story, pageNumber);
  const refs: RefSpec[] = [];
  const refNotes: string[] = [];
  if (opts.withRefs) {
    const present = new Set(panels.flatMap((p) => p.characters.map((c) => c.characterId)));
    for (const c of story.characters) {
      if (!present.has(c.id) || c.role === "extra") continue;
      const img = usableImage(c.sheet);
      if (img && refs.length < 8) {
        refs.push({ label: `model sheet of ${c.name}`, file: img.file });
        refNotes.push(`- Reference image ${refs.length}: model sheet of ${c.name} (face, hair, body, outfit).`);
      }
    }
    const locs = new Set(panels.map((p) => p.locationId).filter(Boolean));
    for (const l of story.locations) {
      if (!locs.has(l.id)) continue;
      const img = usableImage(l.image);
      if (img && refs.length < 10) {
        refs.push({ label: `location ${l.name}`, file: img.file });
        refNotes.push(`- Reference image ${refs.length}: location "${l.name}".`);
      }
    }
  }
  const panelLines = panels.map((p, i) => {
    const slot = slotOf(story, p);
    const scene = sceneOf(story, p);
    const cast = p.characters
      .map((pc) => {
        const c = story.characters.find((x) => x.id === pc.characterId);
        if (!c) return "";
        const outfitId = pc.outfitId ?? scene?.outfits[c.id];
        const outfit = outfitId ? c.outfits.find((o) => o.id === outfitId) : undefined;
        const bits = [pc.action, pc.expression, pc.facing && FACING_WORDS[pc.facing], outfit && `wearing ${outfit.visual || outfit.name}`].filter(Boolean).join(", ");
        return `${c.name}${bits ? ` (${bits})` : ""}`;
      })
      .filter(Boolean)
      .join(", ");
    const loc = story.locations.find((l) => l.id === p.locationId);
    const dialogue =
      opts.lettering === "model" && p.balloons.length
        ? ` Lettering: ${p.balloons
            .map((b) => {
              const who = story.characters.find((c) => c.id === b.speakerId)?.name;
              return `${b.type === "caption" ? "caption box" : b.type === "sfx" ? "sound effect" : `${b.type} balloon${who ? ` from ${who}` : ""}`}: «${b.text}»`;
            })
            .join("; ")}.`
        : "";
    return `PANEL ${i + 1} — ${slot ? slotWords(slot, story) : p.size}: ${p.shot ? `${p.shot}. ` : ""}${p.description}${cast ? ` Characters: ${cast}.` : ""}${loc ? ` Location: ${loc.name}.` : ""}${scene ? ` Time: ${TIME_LIGHT[scene.time]}.` : ""}${p.lighting ? ` Lighting: ${p.lighting}.` : ""}${p.motion ? ` Motion marks: ${p.motion}.` : ""}${dialogue}`;
  });
  const pageScenes = [...new Set(panels.map((p) => sceneOf(story, p)).filter((sc): sc is Scene => !!sc?.staging))];
  const castDefs = story.characters
    .filter((c) => panels.some((p) => p.characters.some((pc) => pc.characterId === c.id)))
    .map((c) => `- ${charLine(c)}`);
  const lines = [
    `Create ONE complete comic book page (portrait ${opts.width}x${opts.height}) containing exactly ${panels.length} panels with clean black borders and white gutters, read ${story.readingDirection === "rtl" ? "right-to-left (manga)" : "left-to-right, top-to-bottom"}.`,
    "Use the panel arrangement exactly as listed. Use the relationship between panels for dynamic effects: characters or effects may break panel borders when it serves the action.",
    styleBlock(story, opts.lettering === "model"),
    refNotes.length ? `REFERENCE IMAGES:\n${refNotes.join("\n")}` : "",
    castDefs.length ? `CHARACTERS (keep them identical in every panel):\n${castDefs.join("\n")}` : "",
    ...pageScenes.map((sc) => stagingLine(sc).replace("STAGING", `STAGING of "${sc.label || sc.id}"`)),
    panelLines.join("\n"),
    opts.lettering === "model"
      ? `LETTERING: draw the speech balloons and captions with EXACTLY the given text, in ${story.language === "it" ? "Italian" : story.language}, clean comic lettering, correct spelling. No other text.`
      : `RULES: ${NO_TEXT_RULE.replace("no panel borders or frames, ", "")} Leave room for balloons that will be added later.`,
  ];
  return { prompt: lines.filter(Boolean).join("\n"), refs };
}
