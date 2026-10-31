import { patchStory, setNarrativeStyle, type NarrativeStyle, type Style } from "./core.js";

/**
 * Preset di stile grafico: punti di partenza da scegliere prima dei personaggi.
 * label e description sono per l'autore; il resto finisce nello stile della storia.
 */
export interface StylePreset extends Omit<Style, "preset"> {
  id: string;
  label: string;
  description: string;
}

export const STYLE_PRESETS: StylePreset[] = [
  {
    id: "comic",
    label: "Fumetto",
    description: "Il fumetto classico: contorni neri decisi, colori pieni e un po' di retino.",
    name: "Fumetto classico",
    kind: "fumetto",
    basePrompt:
      "classic comic book art, bold clean black ink outlines, flat cel-shaded colors with subtle halftone dot shading, expressive faces, dynamic composition, printed comic page look",
    palette: "colori pieni e saturi, neri profondi",
    avoid: "photorealism, 3D render, blurry or sketchy lines, watermark",
  },
  {
    id: "realistic",
    label: "Realistico",
    description: "Graphic novel realistica: proporzioni vere, luce da cinema, dettagli curati.",
    name: "Realistico",
    kind: "realistico",
    basePrompt:
      "realistic graphic novel illustration, cinematic lighting, accurate anatomy and proportions, detailed textures, painterly rendering with soft shading, grounded believable faces",
    palette: "toni naturali, luce cinematografica",
    avoid: "cartoon proportions, exaggerated features, flat colors, anime style",
  },
  {
    id: "cartoon",
    label: "Cartoon",
    description: "Da cartone animato: forme tonde, occhi grandi, colori vivaci.",
    name: "Cartoon",
    kind: "cartoon",
    basePrompt:
      "cartoon animation style, thick rounded outlines, simplified shapes, big expressive eyes, bright cheerful flat colors, playful exaggerated proportions, clean vector look",
    palette: "colori vivaci e allegri",
    avoid: "realistic shading, gritty textures, photorealism, dark muddy colors",
  },
  {
    id: "pixel",
    label: "Pixel art",
    description: "Pixel art fitta: tantissimi pixel, ma ognuno ancora visibile, con l'atmosfera dei giochi retrò.",
    name: "Pixel art",
    kind: "pixel art",
    basePrompt:
      "high-density pixel art, many small square pixels that are each still clearly visible, crisp hard pixel edges, no anti-aliasing, limited color palette with dithering for gradients, retro 16-bit game atmosphere with modern detail",
    palette: "palette limitata stile 16-bit, luci calde e ombre fredde",
    avoid: "smooth gradients, blur, anti-aliasing, painterly brushstrokes, vector lines, photorealism",
  },
  {
    id: "manga",
    label: "Manga",
    description: "Manga giapponese in bianco e nero: retini, linee cinetiche, occhi espressivi.",
    name: "Manga",
    kind: "manga",
    basePrompt:
      "black and white Japanese manga art, crisp fine ink lines, screentone shading, speed lines and dramatic effects, expressive large eyes, dynamic angles, high contrast printed manga page look",
    palette: "bianco e nero con retini grigi",
    avoid: "color, painterly rendering, photorealism, 3D render, western comic coloring",
  },
  {
    id: "noir",
    label: "Noir",
    description: "Ombre nette e nero pieno, come un giallo anni '40: pioggia, lampioni, mistero.",
    name: "Noir",
    kind: "noir",
    basePrompt:
      "film noir graphic novel, stark chiaroscuro, heavy solid black shadows, high contrast ink, dramatic low-key lighting, rain and street lamps, moody cinematic framing, sparse limited color",
    palette: "quasi monocromo, neri pieni con un solo colore d'accento (rosso o giallo)",
    avoid: "bright cheerful colors, soft even lighting, cartoon proportions, pastel tones",
  },
  {
    id: "watercolor",
    label: "Acquerello",
    description: "Come un libro illustrato: acquerelli morbidi, carta che si vede, atmosfera delicata.",
    name: "Acquerello",
    kind: "acquerello",
    basePrompt:
      "watercolor storybook illustration, soft translucent washes, visible paper texture, loose delicate pencil and ink lines, gentle color bleeding at the edges, warm dreamy atmosphere",
    palette: "toni tenui e luminosi, sfumature acquose",
    avoid: "hard black outlines, flat digital colors, photorealism, harsh contrast, 3D render",
  },
  {
    id: "ligne-claire",
    label: "Linea chiara",
    description: "La scuola franco-belga: linea sottile e uniforme, colori piatti, sfondi precisi.",
    name: "Linea chiara",
    kind: "linea chiara",
    basePrompt:
      "ligne claire Franco-Belgian comic style, clean uniform thin black outlines, flat bright colors without shading or hatching, detailed realistic backgrounds, clear readable staging, classic European album look",
    palette: "colori piatti, chiari e luminosi",
    avoid: "hatching, gradients, heavy shadows, sketchy lines, manga screentones, photorealism",
  },
  {
    id: "vintage",
    label: "Vintage pulp",
    description: "Fumetto anni '50 stampato male, nel modo giusto: retino a punti e carta ingiallita.",
    name: "Vintage pulp",
    kind: "vintage",
    basePrompt:
      "vintage 1950s pulp comic, Ben-Day dot halftone coloring, slightly misregistered CMYK print, yellowed aged newsprint paper, bold retro inking, dramatic poses, classic golden age comic look",
    palette: "primari sbiaditi su carta ingiallita",
    avoid: "modern digital gradients, clean vector look, photorealism, 3D render, anime style",
  },
];

/** Elenco "Fumetto, Realistico, ..." per i prompt dell'agent. */
export const presetLabels = () => STYLE_PRESETS.map((p) => p.label).join(", ");

/** Applica un preset come stile della storia; notes aggiunge richieste dell'autore al prompt. */
export async function applyStylePreset(storyId: string, presetId: string, notes?: string): Promise<Style> {
  const style = presetStyle(presetId, notes);
  await patchStory(storyId, { style, actor: "user", note: `Stile grafico: ${STYLE_PRESETS.find((x) => x.id === presetId)!.label}` });
  return style;
}

/** Lo stile grafico che un preset dà alla storia (notes = richieste in più, in inglese). */
export function presetStyle(presetId: string, notes?: string): Style {
  const p = STYLE_PRESETS.find((x) => x.id === presetId);
  if (!p) throw new Error(`Preset ${presetId} non trovato: ${STYLE_PRESETS.map((x) => x.id).join(", ")}`);
  return {
    name: p.name,
    kind: p.kind,
    basePrompt: notes?.trim() ? `${p.basePrompt}, ${notes.trim()}` : p.basePrompt,
    palette: p.palette,
    avoid: p.avoid,
    preset: p.id,
  };
}

/**
 * Stili narrativi proposti: come i preset grafici, punti di partenza per voce,
 * tono, ritmo e dialoghi. label e description sono per l'autore; il resto
 * diventa lo stile narrativo della storia. L'icona la disegna il client.
 */
export interface NarrativePreset extends Omit<NarrativeStyle, "preset"> {
  id: string;
  label: string;
  description: string;
}

export const NARRATIVE_PRESETS: NarrativePreset[] = [
  {
    id: "adventure",
    label: "Avventura classica",
    description: "Un narratore che accompagna il lettore: didascalie brevi, azione chiara, finale di tavola che spinge avanti.",
    name: "Avventura classica",
    voice: "Narratore esterno in terza persona, presente solo nelle didascalie di raccordo (luogo, tempo, salti).",
    tone: "Avventuroso e caldo, con momenti di ironia leggera; mai cinico.",
    pacing: "Scene d'azione serrate alternate a pause di respiro; ogni tavola chiude con una domanda o un piccolo gancio.",
    dialogue: "Battute brevi e chiare, ogni personaggio riconoscibile da come parla; niente spiegoni.",
    rules: ["Massimo due didascalie per vignetta", "L'azione si capisce anche senza leggere"],
    examples: ["Tre giorni di cammino, e la mappa non mentiva: il ponte non c'era più.", "— Saltiamo? — Saltiamo. Ma tu per primo."],
  },
  {
    id: "ironic",
    label: "Ironico",
    description: "Commedia veloce: battute che rimbalzano, un narratore che commenta e prende in giro i personaggi.",
    name: "Ironico",
    voice: "Narratore complice che commenta l'azione con ironia, rivolgendosi a volte al lettore.",
    tone: "Leggero, brillante, autoironico; la tensione si scioglie sempre in una battuta.",
    pacing: "Rapido: gag in tre tempi (preparazione, attesa, battuta) e la battuta finale nell'ultima vignetta della tavola.",
    dialogue: "Botta e risposta veloce, frasi corte, giochi di parole; i personaggi si interrompono.",
    rules: ["Ogni tavola ha almeno una battuta", "La battuta migliore sta nell'ultima vignetta"],
    examples: ["Il piano era perfetto. Il piano, purtroppo, non lo sapeva.", "— Hai un'idea? — Ne ho tre. Sono tutte pessime."],
  },
  {
    id: "noir",
    label: "Noir",
    description: "Prima persona disillusa, città sotto la pioggia, didascalie piene di ombre e metafore taglienti.",
    name: "Noir",
    voice: "Prima persona del protagonista, al passato, in didascalie che sembrano pensieri a voce bassa.",
    tone: "Cupo, disilluso, con un'ironia amara; nessuno è del tutto innocente.",
    pacing: "Lento e carico di tensione; lunghi silenzi, poi violenza improvvisa e brevissima.",
    dialogue: "Battute secche, mezze verità, domande lasciate cadere; nessuno dice tutto quello che sa.",
    rules: ["Le didascalie parlano al passato", "Almeno una metafora forte per scena"],
    examples: ["Pioveva da tre giorni. La città aveva smesso di fingere di essere pulita.", "— Non l'ho mai vista. — Strano. Lei però si ricordava di te."],
  },
  {
    id: "poetic",
    label: "Poetico",
    description: "Poche parole scelte con cura, silenzi lunghi, didascalie che sembrano versi.",
    name: "Poetico",
    voice: "Voce narrante lirica e rarefatta, quasi fuori dal tempo; spesso tace e lascia parlare le immagini.",
    tone: "Malinconico e delicato, pieno di meraviglia per le piccole cose.",
    pacing: "Lento: vignette mute, pause, immagini che respirano; le emozioni arrivano piano.",
    dialogue: "Pochissimo e sottovoce; le cose importanti restano non dette.",
    rules: ["Molte vignette senza testo", "Didascalie di una sola frase"],
    examples: ["D'inverno il mare dimentica il colore. Lei no.", "Restarono lì. Non serviva altro."],
  },
  {
    id: "shonen",
    label: "Shōnen",
    description: "Energia da manga d'azione: monologhi interiori, urla, onomatopee, sfide e amicizia.",
    name: "Shōnen",
    voice: "Monologhi interiori del protagonista nei momenti chiave; nessun narratore esterno.",
    tone: "Energico, sincero, a tratti comico; la determinazione vince sempre sulla paura.",
    pacing: "Esplosivo: crescendo verso lo scontro, vignette d'impatto a tutta pagina, colpi di scena a fine capitolo.",
    dialogue: "Esclamazioni, nomi delle mosse urlati, promesse solenni; onomatopee grandi e frequenti.",
    rules: ["Un momento di svolta emotiva per capitolo", "Le onomatopee fanno parte del disegno"],
    examples: ["(Non posso cadere qui. Non adesso. Non davanti a loro!)", "— Questa è la mia promessa: tornerò più forte!"],
  },
  {
    id: "fairytale",
    label: "Fiaba",
    description: "«C'era una volta»: un narratore che racconta ad alta voce, ripetizioni, meraviglia e una morale lieve.",
    name: "Fiaba",
    voice: "Narratore onnisciente che racconta come a voce alta, in terza persona al passato remoto.",
    tone: "Meraviglioso e caldo, con un pizzico di paura che si scioglie; adatto a tutte le età.",
    pacing: "Regolare e cadenzato, con ripetizioni a tre (tre prove, tre porte, tre domande).",
    dialogue: "Semplice e un po' solenne; formule ricorrenti che i personaggi ripetono.",
    rules: ["Le didascalie aprono e chiudono la storia", "Nessuna parola difficile"],
    examples: ["C'era una volta, in un paese dove la neve cadeva all'insù, una bambina che non aveva paura del buio.", "E da quel giorno, ogni sera, la lanterna rimase accesa."],
  },
  {
    id: "diary",
    label: "Diario",
    description: "Pagine di un diario: prima persona confidenziale, date e pensieri privati sopra le immagini.",
    name: "Diario",
    voice: "Prima persona confidenziale, come pagine di un diario; le didascalie hanno data o ora.",
    tone: "Intimo e sincero, tra ironia e fragilità.",
    pacing: "A episodi: ogni scena è una giornata o un ricordo; salti di tempo segnati dalle date.",
    dialogue: "Naturale e quotidiano; spesso riportato e commentato dalla voce del diario.",
    rules: ["Ogni scena si apre con una data o un'ora", "La voce del diario può contraddire quello che si vede"],
    examples: ["Martedì. Ho detto che non mi importava. Mentivo, ovviamente.", "Ore 23:40. Il messaggio è ancora lì, letto."],
  },
  {
    id: "thriller",
    label: "Brivido",
    description: "Tensione che sale: frasi spezzate, dettagli inquietanti, ogni tavola finisce col fiato sospeso.",
    name: "Brivido",
    voice: "Terza persona vicina al protagonista; le didascalie raccontano solo quello che lui percepisce.",
    tone: "Inquietante e teso; la paura sta in quello che non si vede.",
    pacing: "Lento che accelera: dettagli, silenzio, poi lo spavento; cliffhanger a fine tavola.",
    dialogue: "Sussurri, frasi interrotte, domande senza risposta.",
    rules: ["Mostrare la minaccia il più tardi possibile", "L'ultima vignetta di ogni tavola lascia una domanda"],
    examples: ["La porta era chiusa. Era sicuro di averla lasciata aperta.", "— C'è qualcuno…? — Il silenzio rispose troppo in fretta."],
  },
  {
    id: "silent",
    label: "Senza parole",
    description: "Racconta quasi solo con le immagini: niente narratore, rari suoni e qualche parola che pesa.",
    name: "Senza parole",
    voice: "Nessun narratore: la storia si capisce dalle immagini e dai gesti.",
    tone: "Evocativo; cambia con la storia, ma resta sempre trattenuto.",
    pacing: "Molte vignette piccole per i gesti, vignette grandi per i momenti che contano.",
    dialogue: "Quasi assente: solo suoni, nomi gridati o una battuta decisiva per capitolo.",
    rules: ["Nessuna didascalia", "Al massimo una battuta per tavola"],
    examples: ["DRIIN.", "— Grazie."],
  },
];

/** Elenco "Avventura classica, Ironico, ..." per i prompt dell'agent. */
export const narrativePresetLabels = () => NARRATIVE_PRESETS.map((p) => `${p.id} = ${p.label}`).join(", ");

export const narrativePreset = (presetId: string): NarrativePreset => {
  const p = NARRATIVE_PRESETS.find((x) => x.id === presetId);
  if (!p) throw new Error(`Stile narrativo ${presetId} non trovato: ${NARRATIVE_PRESETS.map((x) => x.id).join(", ")}`);
  return p;
};

/** Usa uno stile proposto come stile narrativo della storia: sostituisce quello di prima. */
export async function applyNarrativePreset(storyId: string, presetId: string): Promise<NarrativeStyle> {
  const { id, label: _label, description: _description, ...fields } = narrativePreset(presetId);
  return setNarrativeStyle(storyId, { ...fields, preset: id }, "user", { dropImage: true });
}
