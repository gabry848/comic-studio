# Comic panel descriptions and image-model prompts for Comic Studio

Research date: 2026-10-31. Model guidance is dated where the source gives a date. Comics-craft sources are mostly writers' blogs and publisher guides, marked as such. Community or third-party claims are labelled.

## 1. Full-script panel description conventions (Dark Horse, Bonelli, writers' advice)

### Takeaway
Publisher and writer guidance agrees on a few points. Keep descriptions short (Dark Horse says a sentence or two is generally enough). Build each panel around one focal point or moment. State only what the art must contain ("if it isn't in the script, don't expect to see it in the art"). List characters in their left-to-right speaking order. Leave camera angles to the artist unless an effect depends on them. There is no industry-wide format standard.

### Cited Findings
- Dark Horse official script format guide (3-page PDF, created 2005). Text was extracted from the PDF. Its font encoding garbles digits, so the numbers marked "decoded" were reconstructed from the character mapping (space=W, period=k, 1-5 = n-r, 0 = m) and should be checked against the PDF — [Dark Horse Script Format Guide](https://images.darkhorse.com/darkhorse08/company/submissions/DHScriptFormatGuides.pdf):
  - "There is no set limit for how much or how little information should be included in each panel description; generally a sentence or two is enough."
  - "If there are specific character traits, objects, or placement of either that you need, make sure you tell the artist. The most important thing to remember: if it isn't in the script, don't expect to see it in the art."
  - "You'll get best results if you list characters in your panel descriptions in the order (left to right) that they need to speak in the panel."
  - Each page is headed with its panel count, e.g. "PAGE ONE (five panels)".
  - "Exact panel layout is usually left to the artist, but if you have something specific in mind, put it in your description."
  - Action sequences: limit to 3-4 panels per page. "The more spectacular your action description, the less room you'll have for other panels on that page." On a page with 5 or more panels, two characters talking leaves no room for a simultaneous background action.
  - Dialogue per panel: "the most 'back-and-forth' dialogue that will comfortably fit in a panel is a comment, a response, and a counter-response."
  - Balloon limits (decoded): about 25 words per balloon and about 50 words per panel at most.
  - Dialogue, SFX and captions are listed in reading order. Modifiers include (OP) for off-panel, (whisper), (small), (burst), (weak). Thought balloons are marked separately.
  - Non-action pages can carry more panels, but "trying to cram too much information into small panels will result in a comic that's difficult to read and visually uninteresting."
- Jim Zub, a working comics writer (blog post, 2012-07-24). Ask what must be shown for the page or panel to work and describe the panel's main focus. Specify size or angle only when the effect needs it. For talking heads, note what characters are doing so the artist can plan body language. For humor, explain what the reader should notice, because "if a reader can't tell where they're supposed to be looking or what the focal point is," the beat fails — [Jim Zub, Rambling About How I Write Comics – Part Four](https://www.jimzub.com/?p=1254)
- Zub drafts long and cuts. About 150 words of panel description can take him 30-45 minutes — [Writing Excuses 7.44 with Jim Zub](https://writingexcuses.com/?p=2419)
- Damian Wampler, MakingComics.com (2014-06-09). The script is "a technical document, not intended for your audience." Once character designs exist, describe only what the character wears and any departures from the standard look (e.g. "HARRY's jacket is soaking wet"). Send each page with a 1-2 sentence summary that tracks emotional and situational shifts (calm → angry) — [Panel Descriptions in the Digital Age Part 1](https://makingcomics.com/2014/06/09/panel-descriptions-digital-age-part-1/)
- Secondary / course material: "one action per panel" and do not paraphrase dialogue in panel descriptions — [Comics Experience homework](https://comicsexperience.com/?p=626631). Focus on the main details first, then add smaller details around them — [Medium, Kelly Bender](https://medium.com/@KellyBender17/comic-panel-description-writing-breakdown-94f2fd141e16). Long descriptions bog the story down — [Story Spread](https://storyspread.squarespace.com/blog/how-to-format-your-comic-script)
- Formats vary by publisher, and there is no industry-wide format — [Wikipedia: Script (comics)](https://en.wikipedia.org/wiki/Script_(comics)); [Blambot Comic Script Basics](https://blambot.com/pages/comic-script-basics)
- A review of *Panel One* (an anthology of pro scripts) describes one script whose descriptions "almost always focused first and foremost on the one story moment that was most important to the panel." The snippet does not make clear whose script it is — [comicsworthreading.com](https://comicsworthreading.com/?p=14715)
- Alan Moore: *Writing for Comics* (a 1985 essay from *Fantasy Advertiser*, reprinted by Avatar in 2003) offers tools for decisions rather than a format. A blog calls his panel descriptions "famously exhaustive," sometimes pages for one image. That is commentary, not a quote from the book — [Wikipedia](https://www.wikipedia.org/wiki/Alan_Moore%27s_Writing_for_Comics); [Inked Realms 002](https://sponge-cobalt-7f87.squarespace.com/articles/inked-realms-002-rhythms-on-the-page)
- Italian practice (secondary sources). The sceneggiatura describes each vignetta's inquadratura and lists the dialogue. For each vignetta, list in order the characters and their actions, the relevant background elements, and the dialogue, set apart from the description (name in caps) — [Institut Français, istruzioni comics](https://if-it2.s3.eu-central-1.amazonaws.com/files/istruzioni_institut_francais_-_comics.pdf). Shots are classed as oggettive, soggettive or semisoggettive, and the shot type tells the reader where to look — [Cafoscari ch.19](https://edizionicafoscari.it/media/pdf/books/978-88-6969-566-7/978-88-6969-566-7-ch-19_9P4H5LP.pdf). The "sceneggiatura bonelliana" is the Sergio Bonelli Editore house standard — [Icrewplay](https://anime.icrewplay.com/scuola-manga-lezione-1-cosa-si-cela-dietro-la-creazione-di-un-fumetto). Reference manuals: Sergio Badino, *Professione sceneggiatore* (preface by Sergio Bonelli), and Crippa & Pasini, *Scrivere per il fumetto* — [sololibri](https://www.sololibri.net/Scrivere-per-il-fumetto-Crippa-Pasini.html)

### Inferences
- For Comic Studio, the "SCENE" paragraph should open with the panel's single focal moment (who does what to whom). Background and props come after, and only if the panel needs them. Dialogue should never be restated inside the scene text.
- Per-panel outfit text should hold only the delta from the model sheet (wet, torn, jacket off). The full outfit belongs in the reference block. This mirrors Wampler's advice and reduces conflicting descriptors.
- Dark Horse's left-to-right speaking order applies directly to AI lettering. If the scene puts the first speaker on the left, balloon placement and tail direction become far more reliable.
- Dark Horse's density limits (3 exchanges and about 50 words per panel, decoded) are good hard caps for the lettering block. Image models render short text far better than long text (see section 3).

### Gaps
- I could not retrieve the full Dark Horse PDF text cleanly. The digits in the balloon-limit sentence are decoded, not read directly.
- I found no primary text from Kurt Busiek, Bendis (*Words for Pictures*), Fred Van Lente or Warren Ellis on panel descriptions in this session. Their books and articles (Bendis *Words for Pictures*, 2014; Busiek's Gear Live 2009 piece) should be checked directly.
- I found no official Bonelli format spec (vignette per tavola, caption length).

## 2. Communicating the emotional beat / intent of a panel

### Takeaway
Professional writers tell the artist what the panel must accomplish (its focal point and why it matters) and what characters are physically doing, so the artist can choose body language. The page-level emotional arc goes in a short summary. No source I found recommends naming an emotion without a physical or staging cue.

### Cited Findings
- Zub: describe the panel's main focus and the information it must convey. For dialogue scenes, note what characters are doing so the artist can plan body language and how it plays against the dialogue. For humor, state what the reader must notice and why — [jimzub.com Part Four](https://www.jimzub.com/?p=1254)
- Wampler: send a 1-2 sentence summary of each page's emotional or situational change (hurt → healed, calm → angry) with the descriptions, so the artist understands the page as a whole. Each page should carry one main point or change in value — [MakingComics 2014](https://makingcomics.com/2014/06/09/panel-descriptions-digital-age-part-1/)
- The *Panel One* review: the strongest descriptions lead with the one most important story moment — [comicsworthreading.com](https://comicsworthreading.com/?p=14715)
- OpenAI's image-prompting guide (April 2026) says to describe people through "scale, body framing, gaze, and object interaction" (e.g. "looking down at the open book, not at the camera"). For mood-heavy scenes, add scale, atmosphere and color detail "so mood is not sacrificed" — [OpenAI Cookbook, GPT Image prompting guide](https://developers.openai.com/cookbook/examples/multimodal/image-gen-models-prompting-guide.md)

### Inferences
- Add an explicit "BEAT / point of this panel" line to Comic Studio's panel schema, e.g. "The point of this panel: Marta realises the letter is from her dead brother; the reader must see her hand freeze before her face changes." Then translate it into visible cues: gaze direction, hand action, posture, distance between characters, and what is in focus. This targets the "generic expressions" and "missing emotional beat" problems.
- Replace bare expression labels ("sad", "angry") with physical descriptors. Examples: "jaw clenched, eyes narrowed at Luca, shoulders squared"; "eyes down, lips pressed thin, fingers twisting the strap of her bag". This follows OpenAI's gaze and body-framing advice. It is also the comics convention of describing what characters do so the artist can act it.
- Use the page summary (the emotional arc from → to) to pick per-panel lighting and shot progression, e.g. pull closer as tension rises.

### Gaps
- I found no published quote from a named pro writer using the exact phrase "the point of this panel is". The practice is described above in paraphrase only.

## 3. OpenAI official guidance for GPT Image models (structure, multiple references, text)

### Takeaway
OpenAI's cookbook guide (model status as of 2026-04-21, gpt-image-2 recommended) has several rules for complex prompts:
- Order the prompt as scene/background → subject → key details → constraints.
- Use short labeled segments.
- Name each input image by index and role.
- State what changes and what must stay the same, and repeat the preserve list each iteration.
- Put literal text in quotes or ALL CAPS, spelling tricky words letter by letter, and demand verbatim rendering.
- Generate one visual beat per panel.

The live image-generation docs now list newer gpt-image-2.5 variants. They still flag text placement and cross-generation character consistency as limitations.

### Cited Findings
All points below come from [OpenAI Cookbook: GPT Image Generation Models Prompting Guide](https://developers.openai.com/cookbook/examples/multimodal/image-gen-models-prompting-guide.md), which states model availability as of 2026-04-21 and is marked "archived" on the page.
- **Models:** gpt-image-2 is recommended for new builds. gpt-image-1.5, gpt-image-1 and gpt-image-1-mini are for migration, legacy or low cost. Keep gpt-image-1 only for short-term stability.
- **Structure:** write prompts as "background/scene → subject → key details → constraints" and include the intended use (ad, UI mockup, infographic) to set polish. For complex requests use "short labeled segments or line breaks instead of one long paragraph"; favor a skimmable template over clever syntax. Minimal, paragraph, JSON-like, instruction or tag formats all work if intent and constraints are clear.
- **Composition:** specify framing (close-up, wide, top-down), viewpoint (eye-level, low-angle), and lighting/mood. State placements explicitly (e.g. top-right).
- **Constraints:** state exclusions explicitly ("no watermark", "no extra text"). For edits, say "change only X" and "keep everything else the same", and repeat the preserve list on every iteration to reduce drift. Creative prompts may reinterpret, so add "do not add new elements or text" when precision matters.
- **Multi-image inputs:** reference each input "by index and description" ("Image 1: product photo… Image 2: style reference…"). Describe how the inputs interact ("apply Image 2's style to Image 1"), and for compositing state what moves where ("Place the dog from the second image into the setting of image 1, right next to the woman"). Try-on: lock face, skin tone, body shape, pose, hair and expression, and allow only the garments to change.
- **Character consistency:** create a reusable "character anchor" image first. For later scenes, pass it to images.edit and restate the character details (outfit, features, palette, personality) plus "do not redesign the character". This is the children's-book series example.
- **Text:** put literal text "in quotes or ALL CAPS". Specify font style, size, color and placement. Spell tricky words letter by letter. Ask for "EXACT, verbatim, no extra characters" and for the text to appear once. Use medium or high quality for small text. Text accuracy may need several iterations.
- **Comics:** "one visual beat per panel", with concrete, action-focused descriptions. The 4-panel example uses size 1024x1536 and quality medium, with a format header and lines like "Panel 1: The owner leaves through the front door."
- **Quality:** start with low for volume. Compare medium or high for small text, close portraits and identity-sensitive edits.
- **gpt-image-2 sizes:** both edges must be multiples of 16, the longest edge under 3840, the edge ratio at most 3:1, and total pixels between 655,360 and 8,294,400. Output above 2560x1440 is experimental.
- **input_fidelity:** the model table says it is disabled for gpt-image-2 (already high fidelity), yet some gpt-image-2 examples still pass input_fidelity="high". The guide does not reconcile this. For gpt-image-1 and 1.5 the values are low and high.

Live docs, fetched 2026-10-31, undated — [OpenAI API docs: Image generation](https://developers.openai.com/api/docs/guides/image-generation):
- **Models:** the page lists gpt-image-2.5-sunburst (for when "editing precision matters most") and gpt-image-2.5-flare (fast everyday generation). Both add xhigh and max quality levels. Earlier models stop at high.
- **Limitations:** text rendering is improved, but "precise placement and clarity can still be difficult". Recurring characters or brand elements "may not stay visually consistent across generations". Layout-sensitive compositions may be hard to place precisely. Complex prompts can take up to 2 minutes.
- **Masks:** with multiple inputs, the mask applies to the first image. Masking is prompt-guided, not pixel-exact.
- **Responses API:** multi-turn editing works via previous_response_id. The action parameter takes auto, generate or edit. The mainline model rewrites prompts and returns revised_prompt.
- **Reference limit:** no maximum number of reference images was visible in the fetched portion. Examples use up to 4.
- Third-party "gpt-image-2 prompting guides" (Atlabs, instagit) make specific claims, e.g. about reference-image limits and text accuracy. They are unverified — [Atlabs](https://www.atlabs.ai/blog/the-ultimate-gpt-image-2-prompting-guide-how-to-use-openai’s-best-image-model-2026)

### Inferences
- Comic Studio's current order (style → format → references → setting → lighting → characters → scene → lettering) is close to OpenAI's scene → subject → details → constraints. Two changes would help:
  - Put the single-sentence beat/action early.
  - Move an explicit constraints/preserve list to the end.
- With several reference images, label every image in one block by index and role, e.g. "Image 1 = Marta model sheet (identity: face, hair, build). Image 2 = Marta outfit 'winter coat'. Image 3 = location 'kitchen'. Image 4 = previous panel (continuity of lighting and props only, NOT composition)". Then refer back to these labels in the character lines ("Marta (Image 1, wearing outfit from Image 2)…"). Without the role note, the model may copy the previous panel's composition.
- Lettering: quote each balloon's exact text, name the speaker and position ("speech balloon top-left, tail pointing to Marta"), list balloons in reading order, add "render each text exactly once, verbatim, no other text", and keep each balloon short. Consider rendering balloons in post when accuracy matters, since OpenAI itself flags placement difficulty.
- Use medium or higher quality for any panel with lettering or a close-up face.

### Gaps
- No dated changelog for the gpt-image-2.5 models was found in the fetched content. Their release dates and the maximum reference-image count are unconfirmed.
- The input_fidelity behavior on gpt-image-2 is contradictory within the official guide.

## 4. Diffusion models (FLUX.2, Z-Image Turbo, SDXL-class): order, length, differences vs GPT Image

### Takeaway
BFL officially states that FLUX.2 weights earlier words more. Its guidance:
- Use Subject + Action + Style + Context.
- Use 30-80 words for most work.
- Use no negative prompts.
- Quote exact text.
- Repeat the full character description in every panel prompt for comics.

Z-Image Turbo officially runs at 8 NFEs with guidance 0 (no CFG), so negative prompts are effectively unusable and all constraints must be phrased positively. GPT Image instead follows long, labeled, instruction-style prompts with index-referenced inputs.

### Cited Findings
- **FLUX.2 [pro]/[max] official guide (undated)** — [BFL docs, FLUX.2 prompting guide](https://docs.bfl.ai/guides/prompting_guide_flux2):
  - Formula "Subject + Action + Style + Context". Word order matters because FLUX.2 weights earlier words more, so lead with the subject, then the action, critical style, context, and secondary details.
  - Length: 10-30 words to explore, 30-80 words for most projects, 80+ for complex scenes.
  - No negative prompts: describe what you want ("sharp focus throughout" rather than "no blur").
  - Text in quotes with placement, font, size and color. Hex colors attached to specific objects.
  - Multi-reference: state each input's role ("subject from image 1, style from image 2, background from image 3"). The [pro] API allows 8 references at 1MP output (9MP total input plus output).
  - JSON prompts for production and multi-subject scenes (schema: scene, subjects[description, position, action], style, color_palette, lighting, mood, background, composition, camera). The model handles JSON and natural language equally well.
  - **Comics:** "Generate each panel separately and repeat the same detailed character description in every panel prompt". The "Diffusion Man" 4-panel example repeats skin tone, hair, suit gradient, emblem and mask in every panel.
- BFL also publishes a "flux-best-practices" agent skill (prompting, T2I, I2I, JSON, typography, multi-reference) — [skills.sh](https://skills.sh/black-forest-labs/skills/flux-best-practices). The full text was not retrieved.
- **Z-Image Turbo official model card** — [Hugging Face Tongyi-MAI/Z-Image-Turbo](https://huggingface.co/Tongyi-MAI/Z-Image-Turbo); paper arXiv 2511.22699, 2025-11-27:
  - num_inference_steps=9 (8 DiT forwards) and guidance_scale=0.0 ("Guidance should be 0 for the Turbo models"). CFG is unsupported for Turbo.
  - Bilingual English/Chinese text rendering.
  - A Prompt Enhancer adds reasoning and world knowledge.
  - Diversity is rated "Low". The official example prompt is a long, detailed English paragraph (subject, clothing, lighting, background).
- Community (third-party) Z-Image advice: Turbo ignores negative prompts, so use in-prompt constraints. Prefer natural language over tag "word salad" — [fliki](https://fliki.ai/blog/z-image-turbo-prompting-guide); [deapi](https://deapi.ai/blog/z-image-turbo-prompting-guide-formula-tips-and-5-example-prompts). One third-party claim says FLUX works best at 15-75 words. It is unconfirmed by BFL, whose own range is 30-80 — [Apatero](https://apatero.com/blog/flux-2-official-prompting-guide-black-forest-labs-2025)

### Inferences
- Draw Things and ComfyUI (Z-Image Turbo) need a different prompt renderer from the GPT Image path:
  - Front-load subject + action + expression cues.
  - Keep to roughly 60-120 words of natural language.
  - Drop the meta instructions ("Image 1 is…", "keep everything else the same") unless a reference-image node actually consumes them.
  - Convert every "no X" into a positive statement.
  - Push lettering to post-production, since in-image English text is far less reliable than with GPT Image (inference; not benchmarked here).
- Low diversity plus a fixed seed on Z-Image Turbo helps panel-to-panel consistency, but it can also make every face's expression look the same. The varied expression must come from explicit physical cues placed early in the prompt.
- With no reference-image conditioning (plain T2I), a verbatim identity anchor string repeated in every panel is the main consistency tool, as BFL's comics example shows. LoRA, IP-Adapter or reference nodes should be considered in ComfyUI.

### Gaps
- I found no official Tongyi prompting guide (length, order) for Z-Image beyond the model card.
- I found no official SDXL or Draw Things prompting guidance in this session.
- The 77-token CLIP truncation for SDXL is from background knowledge, not verified here.

## 5. Character consistency across panels

### Takeaway
Official guidance from both OpenAI and BFL converges on the same core:
- Keep a fixed identity anchor (a reference image and/or a fixed description).
- Restate the same character details verbatim every time.
- Say explicitly what must not change.
- Describe only the per-panel deltas.

OpenAI still lists cross-generation consistency as a known limitation.

### Cited Findings
- OpenAI: create a "character anchor" image, then images.edit it per scene, restating outfit, features, palette and personality plus "do not redesign the character". Repeat the preserve list every iteration. For likeness, lock face, skin tone, body shape and hair — [OpenAI Cookbook](https://developers.openai.com/cookbook/examples/multimodal/image-gen-models-prompting-guide.md)
- OpenAI limitation: recurring characters "may not stay visually consistent across generations" — [OpenAI image generation docs](https://developers.openai.com/api/docs/guides/image-generation)
- BFL: repeat the same detailed character description in every panel prompt — [BFL FLUX.2 guide](https://docs.bfl.ai/guides/prompting_guide_flux2)
- Comics practice: once designs are set, describe only what a character wears and any departures from the standard look — [MakingComics 2014](https://makingcomics.com/2014/06/09/panel-descriptions-digital-age-part-1/). State specific traits, objects and placement, because what is not in the script will not be in the art — [Dark Horse guide](https://images.darkhorse.com/darkhorse08/company/submissions/DHScriptFormatGuides.pdf)

### Inferences
- Keep a per-character canonical identity string (5-8 fixed traits: age, build, skin, hair colour and cut, eye colour, one signature mark) that never varies in wording. Keep a separate per-scene state object (outfit id, hair state such as wet, tied or messy, injuries, held props, dirt) that persists until the script changes it. Inject both into every panel. Outfit inconsistency usually comes from re-describing the outfit in free text each panel with different adjectives.
- Never let the scene paragraph re-describe appearance. It should refer to characters by name only, to avoid conflicting descriptors such as a "red coat" in the character block and a "dark jacket" in the scene.
- Time-of-day and lighting coherence: store a per-scene lighting state (time of day, key light source and direction, colour temperature, weather) and inject it unchanged into every panel of the scene. Use the previous-panel reference for lighting continuity, labelled as such.
- Limit characters per panel. Dark Horse's density warnings, plus OpenAI's composition-control limitation, suggest at most 2-3 fully described characters. Extras go in as a crowd phrase without identity detail.

### Gaps
- I found no quantitative data on how many reference images GPT Image can use before identity degrades.

## 6. Recommended single-panel prompt template and anti-patterns

### Takeaway
A labeled, skimmable template following OpenAI's scene → subject → details → constraints order. It opens with the beat, labels the reference images, injects only per-panel deltas, uses physical acting cues, quotes the lettering, and ends with a preserve/exclude list. Diffusion backends get a compressed, front-loaded natural-language version without meta instructions.

### Cited Findings
- Labeled segments, ordering, index-labelled references, a quoted verbatim text rule, a preserve list, and one beat per panel — [OpenAI Cookbook](https://developers.openai.com/cookbook/examples/multimodal/image-gen-models-prompting-guide.md)
- Subject-first ordering, a 30-80 word length, positive-only phrasing, and character text repeated per panel — [BFL FLUX.2 guide](https://docs.bfl.ai/guides/prompting_guide_flux2)
- Characters listed left to right in speaking order, a sentence or two of description, the action-panel density cap, and the comment/response/counter-response cap — [Dark Horse guide](https://images.darkhorse.com/darkhorse08/company/submissions/DHScriptFormatGuides.pdf)
- One focal point per panel, and describe what characters do so body language can be planned — [Jim Zub](https://www.jimzub.com/?p=1254)

### Inferences
Proposed GPT Image template (inference, built from the sources above):

```
PURPOSE: Single comic panel, [page N panel M] of a [genre] comic. Finished, print-ready art.
STYLE: [fixed style block, identical across the book]
FORMAT: [aspect/size], [shot: e.g. medium close-up, low angle, eye-level], focal point [where].
BEAT: The point of this panel: [one sentence — the single moment and what the reader must feel/notice].

REFERENCE IMAGES:
- Image 1: [Name] model sheet — use for face, hair, build, colours. Do not redesign.
- Image 2: [Name] outfit "[outfit id]" — clothing only.
- Image 3: Location "[place]" — architecture/layout only.
- Image 4: Previous panel — continuity of lighting, props and clothing state only; new composition.

SETTING: [place, time of day], [weather].
LIGHTING: [key light source + direction], [colour temperature], [mood words ≤3]. Same as rest of scene.

CHARACTERS (left to right, in speaking order):
- [Name] (Image 1, outfit from Image 2; state: [deltas only: wet hair, torn sleeve, holding mug]):
  action: [one verb phrase]; acting: [gaze target, facial muscles, posture, hands]; position: [left/centre/right, foreground/background].
- [Name 2] ...

SCENE: [1–3 sentences: the single moment, spatial relation between characters, the one key prop. Refer to characters by name only; no appearance re-description.]

LETTERING (render each exactly once, verbatim, clean comic font, no other text):
1. Speech balloon, top-left, tail to [Name]: "EXACT TEXT"
2. Caption box, top edge: "EXACT TEXT"
SFX: "KRAK" hand-drawn, near [object].

CONSTRAINTS: Keep identities and outfits exactly as references. One moment only, no inset panels, no panel borders inside the image, no extra characters, no watermark, no text other than listed.
```

Diffusion variant (Z-Image / Draw Things / FLUX), about 60-120 words, front-loaded:
`[shot], [Name canonical identity string] [action] with [physical acting cues], [Name2 …], in [setting], [time of day, lighting], [key prop], [style block]`. Use only positive phrasing. Leave out the image-index meta text unless reference nodes consume it. Do lettering in post.

Anti-patterns:
1. **Emotion labels without physical cues** ("sad", "angry") give generic faces. Use gaze, brow, mouth, posture and hands instead (OpenAI gaze/body advice; comics practice of describing what characters do).
2. **Multi-action panels** ("she opens the door, sees him and drops the bag") break the one-beat rule. Split them into separate panels or pick the single frozen moment.
3. **Too many characters** fully described in one panel. Cap at 2-3 and use a crowd phrase for extras (Dark Horse density; OpenAI composition limitation).
4. **Stacked adjectives and quality spam** ("ultra detailed, masterpiece, 8k, cinematic, epic"). Name medium, materials and lighting instead (OpenAI specificity advice).
5. **Contradictory descriptors**, e.g. the outfit described differently in the character block and the scene, or "night" in setting but "sunlit" in lighting. Use a single source of truth per attribute.
6. **Re-describing the full outfit each panel** in free text. Reference the outfit id or image and describe only the deltas (Wampler).
7. **Unlabelled reference images**, or a previous panel without a role statement, lead to copied composition or identity bleed (OpenAI index-and-role rule).
8. **Negative-only constraints** on FLUX or Z-Image Turbo ("no blur"). These models do not use negative prompts (BFL; Z-Image has CFG 0), so phrase them positively.
9. **Long dialogue in balloons**, over about 25 words per balloon or 3 exchanges per panel (Dark Horse). Text accuracy drops, so keep it short and quoted.
10. **Dialogue paraphrased in the scene description**, which can produce stray text. Keep dialogue only in the lettering block.
11. **Camera jargon over-specification** (exact focal lengths). OpenAI says camera specs are interpreted loosely, so use them for overall look only.

### Gaps
- This template has not been tested against Comic Studio's actual outputs. An A/B on a few panels would be needed to verify the improvements in expression variety and outfit consistency.
