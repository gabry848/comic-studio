# Guida: descrivere una vignetta per il modello d'immagine

"Se non è nella sceneggiatura, non aspettarti di vederlo nel disegno" (guida Dark Horse). Ma neanche troppo: una vignetta è **un solo istante** con **un solo punto focale**. Il sistema compone il prompt finale dai campi della vignetta (stile, inquadratura, riferimenti, luogo, ora della scena, personaggi, scena, nuvolette); il tuo lavoro è riempire bene i campi.

## 1. I campi, uno per uno
- `beat` (in inglese, una frase): **il senso della vignetta**, cosa deve provare o notare il lettore, compreso il sottotesto. «She pretends the compliment means nothing; the reader must catch the smile she hides behind the cup.» È la prima cosa che il modello legge dopo l'inquadratura.
- `shot`: inquadratura e angolazione (`medium close-up, eye level`, `over-the-shoulder shot from behind Gabriele`, `wide establishing shot, high angle`). Scegli in base al beat: emozione negli occhi → primo piano; relazione nella distanza → piano medio a due; luogo nuovo → campo lungo.
- `description` (in inglese, 1-3 frasi): apre con **chi fa cosa a chi** in quell'istante, poi la relazione nello spazio (distanza, chi è più vicino alla camera) e l'unico oggetto che conta. Sfondo solo se serve. Regole:
  - **una sola azione**, l'istante congelato: non «apre la porta, lo vede e lascia cadere la borsa», ma l'istante in cui la borsa scivola;
  - **i personaggi si chiamano per nome, senza ridescriverli**: aspetto e vestiti arrivano da cast e scena; ridescriverli crea contraddizioni («giacca rossa» nel cast e «giacca scura» nella scena);
  - **niente dialoghi parafrasati** nella descrizione: finiscono come testo sbagliato nell'immagine;
  - niente scritte da disegnare, salvo indispensabili e brevissime.
- `characters`: solo chi si vede, al massimo 2-3 descritti a fondo; le comparse diventano «a few passers-by in the background». Per ognuno:
  - `action`: un verbo, un gesto, con la direzione quando conta (`firing up at the ledge on the right`, `turning around toward the shots behind him`);
  - `expression`: recitazione fisica (vedi la guida recitazione);
  - `position`: left, center, right, foreground, background. **Chi parla per primo sta a sinistra**: le nuvolette si leggono da sinistra a destra e le codine puntano giuste;
  - `facing`: verso dove è rivolto sullo schermo, come lo vede il lettore: left, right, front (verso il lettore), back (di spalle). Segue la mappa della scena (guida continuità, sezione 5): chi guarda, spara o corre verso qualcuno è rivolto dal lato in cui sta quel qualcuno. Se cambia lato rispetto alla vignetta prima, scrivi nell'azione che si gira;
  - `outfitId`: solo se cambia rispetto alla scena.
- `sceneId`: la scena (giorno, ora, vestiti). La luce viene da lì.
- `lighting`: solo la sorgente particolare (lampada sul tavolo, riflessi dell'acqua), mai in contrasto con l'ora della scena.
- `mood`: 1-3 parole al massimo.
- `motion`: i segni di movimento da disegnare quando qualcosa si muove forte o colpisce, in inglese: chi si muove, da dove a dove e che segno (linee dietro chi si muove, stella d'impatto, tratti di vibrazione). Vuoto nelle vignette ferme. Vedi la guida azione, sezione 4.
- `freeSpace`: dove lasciare spazio alle nuvolette (deve coincidere con l'anchor della prima nuvoletta).
- `balloons`: testo definitivo prima della produzione; tipi, anchor e parlante giusti (vedi la guida dialogo per le parole).

## 2. Cosa evitare
1. **Etichette di emozione** senza segni fisici ("sad", "warm"): facce generiche.
2. **Più azioni in una vignetta**: rompe la regola dell'istante unico.
3. **Troppi personaggi** descritti per intero nella stessa vignetta.
4. **Aggettivi accumulati e parole magiche** ("ultra detailed, masterpiece, 8k, epic, cinematic"): meglio nominare materiali, luce, distanza.
5. **Descrizioni in contraddizione** tra cast, scena e vignetta (vestito, ora, luce): ogni cosa ha una sola fonte, la scena per vestiti e ora, il cast per l'aspetto.
6. **Ridescrivere il vestito intero** in ogni vignetta: si sceglie il vestito con la scena; nella vignetta si scrive solo la differenza (bagnato, maniche arrotolate, giacca sulle spalle).
7. **Nuvolette lunghe**: oltre 20 parole il modello sbaglia più facilmente il testo, e il disegno non respira.
8. **Gergo da fotografo troppo preciso** (focali esatte): il modello lo interpreta in modo vago; basta l'inquadratura.
9. **Negazioni come unica indicazione** ("not smiling"): scrivi il positivo ("mouth closed and relaxed, lips straight"). I modelli locali (ComfyUI, Draw Things) non capiscono bene le negazioni.

## 3. Ritmo tra le vignette
- Alterna campi e piani: campo lungo d'ambientazione all'inizio di una scena nuova, poi piani medi, primi piani per i momenti forti.
- Dopo una battuta pesante, una vignetta di pausa senza parole (stessa inquadratura o più stretta, un piccolo cambiamento).
- Nelle scene di dialogo, la reazione di chi ascolta è spesso la vignetta più importante.

## 4. Esempio
NO:
- description: «Maria and Gabriele talk happily on the yacht deck, Maria wearing her blue swimsuit and Gabriele in a white shirt, the sea is beautiful.»
- expression: Maria `happy`, Gabriele `warm`

SÌ:
- beat: «Gabriele cheats at cards and Maria lets him, pretending not to notice; the reader sees she noticed.»
- shot: `medium two-shot, eye level, slightly from Maria's side`
- description: «Gabriele slides a card from under the table napkin while looking at the sea; Maria, across the small table, watches his hand over the top of her own cards. The wind lifts the corner of the deck of cards between them.»
- Maria (left): action `holding her cards up to her chin`; expression `eyes narrowed on his hand, one corner of the mouth pulled up, eyebrows calm`
- Gabriele (right): action `slipping a card under the napkin`; expression `innocent face turned to the sea, lips pressed to hold back a grin`
