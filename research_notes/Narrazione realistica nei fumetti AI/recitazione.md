# Character acting in comics (recitazione): expressions, body language, staging, and prompting image models

Scope: how comics/animation professionals approach acting; facial anatomy of expressions and blends; body language and proxemics; staging by shot size; coherence with dialogue; prompt-writing rules for GPT Image and diffusion models (Flux/SDXL/Z-Image); a ~40-entry vocabulary table for a grounded romance.

Source-quality legend: [OFFICIAL] = vendor docs; [ACADEMIC] = peer-reviewed / arXiv; [BOOK] = primary book (often only via secondary summary, noted); [COMMUNITY] = blogs, vendor marketing, lore; [SYNTHESIS] = my inference / craft synthesis, not directly sourced.

## 1. How do comics and animation professionals approach acting?

### Takeaway
Professionals treat expression as the visible result of a thought/intention inside a scene (Hooks: thought -> emotion -> action; a scene is a negotiation), built from a small set of readable basic emotions combined into blends (McCloud, Ekman), and carried by the whole body, not only the face (Eisner's "body grammar"). For Comic Studio this means: the screenwriter should write what the character *wants / is hiding* in the beat, then the physical result, not an adjective.

### Cited Findings
- McCloud, *Making Comics* (2006): six basic emotions (joy, sadness, anger, fear, surprise, disgust) at varying intensity are the building blocks; skilled artists combine them into complex, nameable blends — [UvA abstract of empirical study](https://dare.uva.nl/id/cf94ee41-3c08-4407-93ac-547a8ef5e7cb); list of six — [Making Comics, Wikipedia](https://en.wikipedia.com/wiki/Making_Comics) [BOOK via secondary]
- Reviewers note McCloud shows how the expressions mix and derive from underlying musculature; Publishers Weekly calls the six-emotion reduction "weirdly reductive" but "pretty compelling" — [Bob's Comics Reviews](https://www.zompist.com/bob48.html); [Publishers Weekly](https://www.publishersweekly.com/9780060780944) [COMMUNITY/press]
- An empirical test of McCloud's proposal (Visual Communication, 2018, DOI 10.1177/1470357218784075) tested intensity, labelling and compositionality (blends) and found the tasks "much more difficult than would have been expected"; intensity matching worked best — [UvA repository](https://dare.uva.nl/id/cf94ee41-3c08-4407-93ac-547a8ef5e7cb) [ACADEMIC, abstract only]
- Eisner, *Expressive Anatomy for Comics and Narrative* (2008, posthumous, third of his instructional series) centers on "body grammar": movement, body mechanics, facial expression and posture as storytelling tools, both "subtle and overt" — [W. W. Norton](https://wwnorton.co.uk/books/9780393331288-expressive-anatomy-for-comics-and-narrative); [Booktopia blurb](https://booktopia.com.au/expressive-anatomy-for-comics-and-narrative-will-eisner/book/9780393331288.html) [BOOK via publisher blurb]
- Faigin, *The Artist's Complete Guide to Facial Expression* (1990), organizes expression around three zones: forehead/brows, eyes, mouth/chin, focusing on muscle action — [Sessions College review](https://sessions.edu/notes-on-design/print-picks-the-artists-complete-guide-to-facial-expression); his UW course syllabi list named expression patterns such as "The Brow of Distress", "The Scowl", "The Glare" — [UW CSE464 syllabus](https://courses.cs.washington.edu/courses/cse464a/24su/administrative/syllabus_2024su.pdf) [BOOK via secondary]
- Ed Hooks' seven acting principles (as summarized): (1) thinking leads to conclusions, emotion leads to action; (2) we empathize only with emotion; (3) theatrical reality is not regular reality; (4) acting is doing, and also reacting; (5) a character plays an action until something makes him play a different one; (6) scenes begin in the middle; (7) a scene is a negotiation — [adweaver blog summary](https://adweaver.blogspot.com/2012/12/7-acting-principle-ed-hooks.html) [BOOK via blog]
- Class notes from Hooks: "emotion is a result of thinking; movement is a result of thinking" — summarized in search of [thinkinganimation.com](https://www.thinkinganimation.com/acting-for-animators-2) and a Griffith paper citing Hooks that actions begin with a thought, which becomes an emotion, then the body moves — [Griffith repository](https://research-repository.griffith.edu.au/server/api/core/bitstreams/816b452a-8dd2-5167-81d1-6028337f0a07/content) [secondary]

### Inferences
- [SYNTHESIS] Translate Hooks into a screenwriter field: each character per panel should carry an *intention* ("wants him to stay but won't ask") and an *obstacle*; the expression is the physical result of the intention meeting the obstacle. Adjectives like "warm" describe neither.
- [SYNTHESIS] "Acting is reacting" -> the listener in a two-shot needs an expression as specific as the speaker's; the reaction is often the more important face.
- [SYNTHESIS] "Play an action until something changes it" -> expressions should persist across consecutive panels and change only at a beat shift; random variation panel-to-panel reads as noise, but identical "warm" for 30 panels reads as no acting at all.
- [SYNTHESIS] The 2018 study suggests blends are harder to read than McCloud implies: in a panel, a blend must be anchored by context (dialogue, prop, body) and by one dominant facial cue.

### Gaps
- Could not access chapter-level content of Eisner, McCloud (ch. 2 "Character expression/body language") or Faigin directly; claims are via blurbs/reviews. Specific Eisner examples (e.g., posture charts) not verified.

## 2. Concrete anatomy of expressions, blends and micro-expressions

### Takeaway
Readable expression is three zones (brows, eyes/lids, mouth/jaw) plus head angle and gaze. Genuine vs. social smiles differ mainly at the eyes (cheek raise/eye narrowing) and symmetry; sadness and worry live in the inner brow; blends are created by mixing zones (e.g., smiling mouth + worried brow). Masking (a smile covering another emotion) leaks through the eyes and asymmetry.

### Cited Findings
- FACS: the Duchenne (felt) smile = AU12 lip-corner puller + AU6 cheek raiser; AU6 lifts the cheeks, narrows the eyes and wrinkles the skin around them; AU12 is present in all smiles — [iMotions on Duchenne smile](https://imotions.com/blog/learning/research-fundamentals/duchenne-smile/); [PMC article](https://pmc.ncbi.nlm.nih.gov/articles/PMC8340880) [ACADEMIC/secondary]
- Contested: Girard and colleagues argue AU6 may be an artifact of smile intensity rather than a unique marker of genuine joy (AU6 becomes more likely as AU12 intensifies) — [PMC7193529](https://pmc.ncbi.nlm.nih.gov/articles/PMC7193529) [ACADEMIC]
- Noldus (FaceReader vendor): real smiles showed more AU6/AU7, false smiles more AU14 (dimpler/tightened corners) — [Noldus blog](https://www.noldus.com/blog/smile-you-mean-it) [COMMUNITY/vendor]
- Ekman & Friesen display rules: people amplify, attenuate, cover or inhibit expressions; masking = showing another expression (e.g., a smile) over felt anger/sadness — [Lancaster glossary](https://www.lancaster.ac.uk/fas/psych/glossary/display_rules/) [ACADEMIC glossary]
- Masking smile uses the same smiling muscle but with traces of the concealed negative emotion; false smiles tend to be more asymmetrical and lack eye-muscle involvement — [Ekman et al. 1988 PDF](https://humintell.com/wp-content/uploads/2022/04/Ekman-et-al-1988.pdf) [ACADEMIC]
- Faigin (as reported): the sympathetic grief+joy blend depends on inner-brow movement ("kink in the eyebrows"); tweaking only mouth corners on a closed-mouth smile raised "happy" ratings ~30% — reported by The Aesthetic Guide (page returned 403 on fetch; quote from search snippet only) — [The Aesthetic Guide](https://www.theaestheticguide.com/rhytidectomy/a-critical-examination-of-facial-expression) [secondary, unverified]
- Muscle-level description is advocated by some video-prompt practitioners because a named emotion is "sampled diffusely" across training data — [Higgsfield FACS skill page](https://claudeskills.info/zh/skills/OSideMedia/higgsfield-ai-prompt-skill/higgsfield-facs/) [COMMUNITY]

### Inferences
- [SYNTHESIS] Zone checklist for every non-neutral face: brows (raised / knit / inner corners up / one raised / flat), lids (wide / heavy / narrowed / lowered gaze / squint from cheeks), gaze (at partner / away / down / sidelong / at object), mouth (closed-pressed / parted / corners up-down / one corner / bitten lip / jaw set), head (tilt, chin down/up, turned away).
- [SYNTHESIS] Blend recipe = dominant zone + contradicting zone: "polite smile hiding disappointment" = mouth smiles, eyes don't crinkle, brows slightly up at inner corners, gaze drops right after. "Embarrassed smile" = smile + gaze down/away + hand to face/neck + head ducked. "Suppressed laughter" = lips pressed, cheeks raised, eyes crinkled/watery, shoulders tense, looking away.
- [SYNTHESIS] True micro-expressions (1/25 s) are not depictable as such; in comics the equivalent is a *leak*: one zone betraying the mask, or a dedicated reaction panel showing the face a moment after the line.

### Gaps
- No authoritative full emotion-to-AU prototype table retrieved (EMFACS manual not openly available); the vocabulary table below is craft synthesis informed by FACS, not a validated mapping.

## 3. Body language, hands, proxemics, touch, orientation, props

### Takeaway
Distance and orientation do more relational storytelling in a romance than faces: Hall's zones give a concrete scale (intimate < ~45 cm, personal ~45 cm–1.2 m, social ~1.2–3.6 m), and changes across panels (stepping in, turning away, a hand stopping short) are the beats. Props give hands something truthful to do.

### Cited Findings
- Hall's proxemic zones: intimate 0–18 in (~0–45 cm), personal 1.5–4 ft (~45 cm–1.2 m), social 4–12 ft (Hall's close/far phases 4–7 / 7–12 ft), public 12–25 ft+ — [Proxemics, Wikipedia](https://en.wikipedia.org/wiki/Proxemics); [MIT Press Reader](https://thereader.mitpress.mit.edu/understanding-personal-space-proxemics)
- Distances vary by culture; in much of Europe and Latin America social distance is about half the American norm — [MIT Press Reader](https://thereader.mitpress.mit.edu/understanding-personal-space-proxemics)
- Eisner frames posture and body mechanics as "body grammar" central to comics storytelling — [W. W. Norton](https://wwnorton.co.uk/books/9780393331288-expressive-anatomy-for-comics-and-narrative)
- OpenAI's prompting guide recommends specifying body framing, gaze and object interaction for people (e.g., "looking down at the open book, not at the camera"; "full body visible, feet included") — [OpenAI Cookbook, GPT image prompting guide](https://developers.openai.com/cookbook/examples/multimodal/image-gen-models-prompting-guide) [OFFICIAL]

### Inferences
- [SYNTHESIS] Body vocabulary for grounded romance: open vs. closed torso (arms crossed, bag held in front as barrier), feet/torso pointing toward or away from partner, leaning in vs. leaning back, mirroring the partner's posture (rapport), self-touch (hand on nape = embarrassment; rubbing thumb over knuckles = anxiety; tucking hair = self-consciousness), hand that reaches and stops, hands busy with a prop (stirring coffee too long, folding a receipt) to avoid eye contact.
- [SYNTHESIS] Write distance explicitly in `position` ("half a step apart, inside arm's reach", "across the table, a full arm's length", "side by side on the bench, shoulders almost touching"); it is the most reliably rendered relational cue.
- [SYNTHESIS] Touch should escalate deliberately across the story (sleeve -> hand -> face); a story where touch appears in panel 3 has nowhere to go.

### Gaps
- No primary-source body-language research (e.g., Navarro, Mehrabian) fetched; cues above are craft convention, not validated statistics.

## 4. Staging: shot size, eye lines, beat and reaction panels

### Takeaway
Subtle facial acting needs close-ups; body language and distance need medium/full shots; one clear beat per panel. Silent beat panels and reaction panels are where subtext lands. Official image-model guidance aligns: one visual beat per panel, concrete action, explicit framing and gaze.

### Cited Findings
- OpenAI: for story-to-comic, "define the narrative as a sequence of clear visual beats, one per panel" and keep descriptions "concrete and action-focused"; their example carries emotion through action ("posture shifting, eyes sharp with possibility") — [OpenAI Cookbook §4.7](https://developers.openai.com/cookbook/examples/multimodal/image-gen-models-prompting-guide) [OFFICIAL]
- OpenAI: specify framing, viewpoint and lighting; compare medium/high quality for "close-up portraits" — [OpenAI Cookbook §2](https://developers.openai.com/cookbook/examples/multimodal/image-gen-models-prompting-guide) [OFFICIAL]
- Hooks: "acting is doing; acting is also reacting"; "scenes begin in the middle" — [adweaver summary](https://adweaver.blogspot.com/2012/12/7-acting-principle-ed-hooks.html)

### Inferences
- [SYNTHESIS] Shot-size rule for the screenwriter: if the beat's information is in the eyes/mouth (hesitation, leak, held-back smile) -> close-up or medium close-up and the expression field must be fully specified; if it is in distance/orientation (pulling away, leaning in) -> medium/full two-shot and `position` carries the beat, face can be simpler; at wide/establishing scale faces are unreadable, so don't spend detail there.
- [SYNTHESIS] Eye lines: state who looks at whom/what. "Looking at her" vs "looking at his cup while she talks" is a whole beat. Avoid "looking at the camera" unless intended.
- [SYNTHESIS] Silent beat panel after a loaded line (no dialogue, same framing or tighter, a small change: gaze drops, hand stills) is the comics equivalent of a pause; QA should flag scenes with zero silent/reaction panels at key emotional turns.

### Gaps
- McCloud's specific guidance on panel transitions/close-ups for emotion not retrieved directly in this session.

## 5. Consistency with dialogue/subtext; restraint vs. exaggeration

### Takeaway
Expression should play the subtext, not the text: in grounded romance people often say one thing and show another (display rules). Not everyone smiles; in a two-hander, give the characters contrasting states. Intensity should match art style: realistic styles need low-intensity, asymmetric, partial expressions; manga allows iconic exaggeration.

### Cited Findings
- Display rules (attenuate/mask/inhibit) are normal social behaviour; masking smiles conceal felt negative emotion — [Lancaster glossary](https://www.lancaster.ac.uk/fas/psych/glossary/display_rules/); [Ekman et al. 1988](https://humintell.com/wp-content/uploads/2022/04/Ekman-et-al-1988.pdf)
- Hooks: "a scene is negotiation"; "theatrical reality is not the same as regular reality" — [adweaver summary](https://adweaver.blogspot.com/2012/12/7-acting-principle-ed-hooks.html)
- Intensity was the most reliably read dimension of comic faces in the McCloud study — [UvA](https://dare.uva.nl/id/cf94ee41-3c08-4407-93ac-547a8ef5e7cb)

### Inferences
- [SYNTHESIS] Rules for the screenwriter/QA:
  1. Every expression must answer: what does the character feel, what do they show, and is there a gap? Write the *shown* face, with one leak if there's a gap.
  2. Expression must be compatible with the line: a teasing line -> one-sided smile/raised brow, not "tender"; an apology -> gaze down, brows up at inner corners, not "hopeful".
  3. Ban list (as standalone values): warm, hopeful, tender, attentive, playful, happy, sad, neutral, soft. Allowed only after a physical description.
  4. No empty expressions for characters in shot at close/medium scale.
  5. Max one smiling face per two-shot unless the beat is shared joy; vary within a page.
  6. Intensity scale 1–3 for grounded realism; reserve 4–5 for climaxes.
  7. Repetition check: the same physical description should not recur more than ~2–3 times per chapter for a character, except as a deliberate signature tic.
- [SYNTHESIS] Give each lead 2–3 signature tells (e.g., she rubs her thumb against her ring finger when nervous; he looks at the ceiling before saying something honest) to create consistency and character-specific acting.

### Gaps
- No empirical source on reader perception of "everyone smiling" in AI comics; this is an observed product issue.

## 6. Prompting image models for specific expressions

### Takeaway
Describe the physical configuration of one moment (brows, eyes, gaze, mouth, head, hands) in plain natural language, near the start of the character's description, rather than stacked emotion adjectives. Phrase exclusions positively for Flux (no negative prompts) and expect negation ("not smiling") to be unreliable in CLIP-based SD/SDXL; GPT Image follows explicit constraints better and supports iteration/edits. Expect failure modes: default smile, symmetric "stock" faces, dead eyes, over-acting.

### Cited Findings
- OpenAI [OFFICIAL]: write prompts in a consistent order "background/scene → subject → key details → constraints"; for complex requests use "short labeled segments or line breaks"; "for production systems, prioritize a skimmable template over clever prompt syntax"; state exclusions explicitly; iterate with "small, single-change follow-ups"; for edits "change only X" + "keep everything else the same" and repeat the preserve list each iteration; describe gaze/framing/object interaction for people; example emotion phrasing "She is clearly afraid but focused on escaping"; character consistency via an anchor image and restated invariants ("Do not redesign the character") — [OpenAI Cookbook: GPT image models prompting guide](https://developers.openai.com/cookbook/examples/multimodal/image-gen-models-prompting-guide) (covers gpt-image-2, 1.5, 1, 1-mini; page marked archived)
- OpenAI [OFFICIAL]: for photorealism ask for "real texture (pores, wrinkles, fabric wear, imperfections)" and avoid studio-polish words — same source §4.3
- BFL FLUX.2 [OFFICIAL]: framework "Subject + Action + Style + Context"; "FLUX.2 pays more attention to what comes first"; natural language and JSON both understood (JSON schema has per-subject "position", "action", "pose" fields); "FLUX.2 does not support negative prompts" — rephrase ("sharp focus throughout" instead of "no blur"); 30–80 words usually ideal; repeat the same detailed character description in every prompt for consistency — [BFL FLUX.2 prompting guide](https://docs.bfl.ai/guides/prompting_guide_flux2)
- CLIP-based text encoders handle negation poorly: "a dog running" and "a dog not running" embed very close; models can render the excluded concept due to strong associations — [ICLR 2026 supplement](https://proceedings.iclr.cc/paper_files/paper/2026/file/8607450734c14f1e0e1c89d35e1a9218-Supplemental-Conference.pdf); standard SD fails to avoid negated objects far more than it follows positives — [arXiv 2505.18434](https://arxiv.org/pdf/2505.18434); in SD 1.5 concept tokens dominate and instruction words have negligible effect — [arXiv 2604.01514](https://arxiv.org/pdf/2604.01514); negation fixes for CLIP don't transfer to T5-based SD3/Flux — [arXiv 2508.10931](https://arxiv.org/html/2508.10931v1) [ACADEMIC]
- Community: muscle-based description beats emotion labels because labels are sampled diffusely — [Higgsfield FACS skill](https://claudeskills.info/zh/skills/OSideMedia/higgsfield-ai-prompt-skill/higgsfield-facs/); AI faces that change only the mouth look fake, genuine smile needs eyes — [looktara blog](https://looktara-landing-mridul.pages.dev/blog/ai-headshot-natural-expression-techniques); negative prompts "no smile", "no raised eyebrows" suggested for SD — [promptshotai](https://www.promptshotai.com/blog/negative-prompts-for-realistic-facial-expression-with-ai) [COMMUNITY, low evidence]

### Inferences
- [SYNTHESIS] Prompt-writing rules (renderer side):
  1. One moment, one dominant expression per character. Describe it in 2–4 physical clauses (brows, eyes/gaze, mouth, head/hands). E.g., "lips pressed together, one corner pulled up, eyes lowered to her cup" not "shy, playful, warm, tender".
  2. Put the expression clause right after the character identity, before setting/style (Flux attends to earlier text; OpenAI order: scene→subject→details is fine as long as the face is in subject details).
  3. Pair the label with physics only if useful: "a suppressed smile (lips pressed, cheeks lifted)". Never a label alone.
  4. Exclusions: for Flux/Z-Image/SDXL write the positive alternative ("mouth closed and relaxed, lips straight" instead of "not smiling"); for SDXL in ComfyUI a real negative prompt node can carry "smiling, grin, teeth" (weights help), but don't put negation in the positive prompt. For GPT Image, an explicit constraint line ("Neither character is smiling.") is acceptable per OpenAI's constraint guidance, but still lead with the positive description.
  5. Asymmetry words fight the symmetric stock face: "one eyebrow", "one corner of the mouth", "head tilted", "weight on one leg".
  6. Gaze target always named ("looking at him", "looking past him at the window"); add "not at the camera" only for GPT Image.
  7. For subtle beats request close-up/medium close-up; face detail collapses in wide shots, especially for SDXL at 1024px.
  8. Avoid emotional intensifiers ("extremely", "very sad", "dramatic") in realistic style — they push to over-acting; use "slight", "faint", "barely".
  9. Two characters: give each a separate labeled line ("LEFT, Marco: ... / RIGHT, Elena: ...") so expressions don't bleed between faces (OpenAI labeled segments; Flux JSON per-subject fields).
  10. For identity consistency use reference/anchor images (GPT Image edits, Flux Kontext/IP-Adapter in ComfyUI) and restate invariants; expression should be the *only* thing that changes between reference and panel.
- [SYNTHESIS] Known failure modes and counter-measures:
  - Default pleasant smile -> describe mouth explicitly (closed, pressed, parted, corners down) and remove "warm/friendly/kind/happy" from style text; the cast sheet's "kind expression" can leak into every panel (OpenAI's own anchor example uses "kind expression, gentle eyes") — keep character sheets expression-neutral.
  - Symmetrical, posed faces -> asymmetry cues, head angle, candid/mid-action framing ("mid-sentence", "caught between words").
  - Dead eyes -> specify gaze target and lid state; add eye-area detail (cheeks lifting, crinkles, glistening eyes).
  - Over-acting (wide mouth, tears for mild sadness) -> intensity words "slight/faint", keep to one zone change.
  - Expression bleed between characters -> separate per-character lines.

### Gaps
- No official OpenAI or BFL guidance specifically on facial expressions; no published A/B test comparing emotion labels vs. physical descriptions for still images (only community claims). Z-Image-specific prompting docs not retrieved. Recommend an internal A/B test on Comic Studio's own pipeline.

## 7. Reference vocabulary: beat -> physical description (English, prompt-ready)

### Takeaway
A ready list of ~42 entries for romance, awkwardness, tension, humour, sadness, irritation, flirtation. Each entry is a physical description for prompts plus when to use it. Entries are [SYNTHESIS] grounded in the FACS/Faigin/Ekman cues cited above (Duchenne vs social smile, inner-brow sadness, masking leaks); they are craft vocabulary, not validated FACS codings.

### Cited Findings
- Basis cues: felt smile = cheeks raised, eyes narrowed and crinkled (AU6+AU12) — [iMotions](https://imotions.com/blog/learning/research-fundamentals/duchenne-smile/); masking smile = smile with residual signs of the hidden emotion, often asymmetrical, without eye involvement — [Ekman et al. 1988](https://humintell.com/wp-content/uploads/2022/04/Ekman-et-al-1988.pdf); inner-brow "kink" for grief/sympathy blends — [The Aesthetic Guide (Faigin), snippet only](https://www.theaestheticguide.com/rhytidectomy/a-critical-examination-of-facial-expression); "Brow of Distress", "Scowl", "Glare" categories — [Faigin UW syllabus](https://courses.cs.washington.edu/courses/cse464a/24su/administrative/syllabus_2024su.pdf)

### Inferences

**Romance / affection**
| Beat | Prompt-ready physical description |
|---|---|
| Genuine delight | broad smile reaching the eyes, cheeks lifted, eyes narrowed with crinkles at the corners, head tipped slightly back |
| Quiet fondness (watching partner) | faint closed-mouth smile, relaxed eyelids, soft steady gaze resting on him, head tilted a little toward him |
| Trying not to smile | lips pressed together, one corner twitching up, cheeks slightly lifted, eyes lowered |
| Smitten, caught staring | lips slightly parted, eyes fixed on her, brows relaxed and a little raised, body angled toward her, has stopped mid-motion |
| Shy pleasure at a compliment | small smile tucked down, gaze dropping to the floor, chin lowered, hand tucking hair behind ear |
| Moved, almost tearful | eyes glistening, inner corners of the brows raised, trembling closed-mouth smile, chin slightly puckered |
| Longing from a distance | still face, eyes following him, brows faintly drawn up at the inner corners, lips closed and slack |
| Nervous before a kiss | eyes flicking down to his mouth and back up, lips parted, shallow breath, shoulders raised, leaning in a few centimetres |
| Relief / tension released | eyes closing, exhale through parted lips, shoulders dropping, small helpless laugh |
| Hurt but covering | polite smile that doesn't reach the eyes, brows slightly raised at the inner corners, gaze sliding away a beat later |

**Flirtation / teasing**
| Beat | Prompt-ready physical description |
|---|---|
| Teasing | lopsided smile on one side, one eyebrow raised, chin dipped, looking up at him from under the brows |
| Playful challenge | arms folded loosely, hip cocked, half smile, eyes narrowed with amusement, head tilted |
| Feigned offence | mouth open in mock outrage, hand on chest, eyebrows high, eyes betraying a smile |
| Flirty glance | sidelong look over the shoulder, lids slightly lowered, the corner of the mouth curling up |
| Testing the waters | holding eye contact a second too long, lips together, faint raised brows, still and waiting |

**Awkwardness / embarrassment**
| Beat | Prompt-ready physical description |
|---|---|
| Embarrassed smile | sheepish grin with teeth clenched, head ducked, eyes looking away, hand rubbing the back of the neck |
| Mortified | eyes squeezed shut, face partly hidden behind one hand, shoulders hunched up |
| Awkward silence | both looking in different directions, tight closed-mouth half smiles, hands fidgeting with a cup / strap |
| Unsure what to say | mouth opening slightly then closing, brows knit faintly, gaze searching the table |
| Caught off guard | eyebrows shot up, eyes wide, frozen mid-gesture, lips parted |
| Blushing | flushed cheeks and ears, gaze down, lips pressed, fingers tightening on her sleeve |

**Tension / conflict / irritation**
| Beat | Prompt-ready physical description |
|---|---|
| Mild irritation | flat mouth, brows lowered and drawn together slightly, eyes narrowed, short exhale through the nose |
| Suppressed anger | jaw clenched, lips pressed thin, nostrils flared, unblinking stare, hands gripping the edge of the table |
| Cold withdrawal | face expressionless, chin raised, eyes looking past him, body turned three-quarters away |
| Defensive | arms crossed tight, shoulders up, chin down, eyes guarded, leaning back |
| Exasperated | eyes rolled up to the ceiling, head tipped back, lips pursed, hand pinching the bridge of the nose |
| Hurt accusation | brows pulled together and up, eyes wet and direct on him, mouth tight, voice-like tension in the neck |
| Holding back words | lips parted then closed, swallowing, gaze dropping, fingers curling into a fist |
| Disbelief | head pulled back, brows high and uneven, half-open mouth, a short incredulous smile |

**Sadness / vulnerability**
| Beat | Prompt-ready physical description |
|---|---|
| Quiet sadness | inner ends of the eyebrows raised and drawn together, heavy eyelids, gaze lowered, corners of the mouth slightly down |
| Fighting tears | chin trembling, lips pressed hard together, eyes glassy and blinking, looking up to stop the tears |
| Resigned | small tired half smile, eyes downcast, shoulders slumped, slow exhale |
| Lonely | sitting with knees drawn up, staring at the phone screen, face slack, eyes unfocused |
| Regret | eyes closed briefly, brows pinched, head lowered, hand over mouth |

**Humour / lightness**
| Beat | Prompt-ready physical description |
|---|---|
| Suppressed laughter | lips clamped shut, cheeks puffed and lifted, eyes crinkled and watery, shoulders shaking, looking away |
| Bursting out laughing | head thrown back, mouth open wide, eyes squeezed into crescents, hand on stomach |
| Dry amusement | one corner of the mouth lifted, unimpressed half-lidded eyes, single raised eyebrow |
| Shared joke (two-shot) | both turned toward each other, matching grins, eyes crinkled, leaning in shoulder to shoulder |

**Attention / thought (replacements for "attentive")**
| Beat | Prompt-ready physical description |
|---|---|
| Listening intently | head tilted slightly, eyes steady on the speaker, lips closed and relaxed, leaning forward with forearms on the table |
| Thinking / weighing | gaze unfocused toward the side, brows faintly knit, lower lip caught between teeth, finger tapping the cup |
| Realization | eyes widening slightly, brows lifting, lips parting, body going still |
| Hopeful (physical) | brows lifted, eyes bright and searching his face, small uncertain smile, hands clasped |

Usage notes [SYNTHESIS]:
- Pick one entry per character per panel and adapt to the scene's props/position; do not concatenate two entries.
- Add an intensity word ("faint", "slight", "barely") for realistic style; drop it for manga style and allow iconic exaggeration (sweat drops, blush lines) only if the style sheet permits.
- Screenwriter output format suggestion: `expression: "<physical description, 8–20 words>"`, `body: "<posture/hands/prop>"`, `position: "<distance + orientation relative to the other character>"`, plus a non-rendered `subtext: "<what they feel vs. show>"` used by QA only.

### Gaps
- Entries not empirically validated on GPT Image / Flux / Z-Image; recommend a small render test of ~10 entries per model to prune phrases that collapse into a default smile.
