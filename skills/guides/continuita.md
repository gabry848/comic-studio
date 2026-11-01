# Guida: continuità (giorni, ore, vestiti, didascalie)

Come fa la segretaria di edizione al cinema: **prima** si scompone la storia in scene con giorno, ora, luogo e vestiti, **poi** si "gira". Le vignette ereditano lo stato dalla scena, non lo inventano.

## 1. Le scene
Una scena è un luogo in un momento continuo. Cambia scena quando cambia il luogo o quando passa del tempo. Ogni scena (`scenes` in `script_save`, oppure `scenes_save`) ha:
- `id` breve e leggibile: `g1-porto`, `g2-uni-pausa`, `g3-cena-trattoria`;
- `day`: il giorno della storia, 1 = primo giorno. Se nei dialoghi qualcuno dice "domani", la scena che lo realizza ha `day` + 1; "dopodomani" + 2;
- `time`: dawn, morning, midday, afternoon, golden-hour, evening, night. Decide la luce di tutte le vignette della scena: non scrivere in `lighting` una luce in conflitto (niente sole in una scena `night`);
- `locationId`, `label` (titolo per l'autore, in italiano), `weather` se conta;
- `outfits`: per ogni personaggio principale, l'id del vestito che indossa **in tutta la scena** (dal guardaroba; ometti per il vestito principale);
- `notes`: stato di continuità in inglese, se serve: oggetti in mano, capelli bagnati, giacca tolta, trucco;
- `staging`: la **mappa della scena** in inglese (vedi la sezione 5): dove stanno sullo schermo i punti di riferimento e i gruppi, verso dove si muovono, da dove arriva il pericolo. Serve in ogni scena con 3 o più vignette.

Ogni vignetta ha il suo `sceneId`. Il sistema usa la scena per il vestito, la luce e il riferimento alla vignetta precedente (che non viene passato tra scene diverse, così un vestito vecchio non "contagia" la scena nuova).

## 2. Vestiti
1. **Un vestito per scena.** Dentro la scena non cambia. Se qualcuno si cambia in scena (si toglie la giacca, entra in acqua), il cambio si vede in vignetta e da lì in poi usi `outfitId` nel personaggio della vignetta.
2. **Giorno nuovo, vestito nuovo**, per tutti, protagonista maschile compreso. Lo stesso vestito per più giorni solo con un motivo (una divisa, un viaggio senza bagagli).
3. **Nello stesso giorno ci si cambia solo per un'occasione**: mare, cena elegante, sport, notte. Il cambio cade tra due scene.
4. **Vestito adatto a luogo, meteo e situazione**: costume solo in spiaggia, sugli scogli o in barca, mai in città o a cena; giacca la sera in autunno; abito curato per un ristorante.
5. Se a un personaggio servono più vestiti di quelli che ha, chiedi al regista di farli aggiungere al guardaroba (`outfit_upsert`) invece di riusare quello sbagliato.

## 3. Far capire al lettore che il tempo è passato
Ogni stacco tra scene deve portare almeno un segnale. Quando cambia il giorno, o c'è un salto lungo, serve **una didascalia** oppure **due segnali visivi forti** insieme (inquadratura d'ambientazione all'alba + vestiti nuovi). Il cambio d'abito da solo è un segnale debole.

Segnali visivi: inquadratura d'ambientazione del luogo nuovo, cambio di luce (giorno → sera), vestiti nuovi, un orologio o un telefono, il tempo atmosferico, un oggetto che è cambiato (tazza vuota, borsa diversa).

**Didascalie di tempo e luogo**: brevi, senza verbo, nella prima vignetta della scena, di solito in alto a sinistra (`anchor: top-left`, tipo `caption`):
- «Il giorno dopo.» / «Due giorni più tardi.» / «Sabato mattina.»
- «Genova, Porto Antico.» / «Boccadasse, la sera.» / «Più tardi.»
- Per un flashback: «Dieci anni prima.»

Dentro una scena il tempo è continuo: niente didascalie di tempo.

## 4. Luce, tempo atmosferico, oggetti, lati
- La luce viene da `time` ed è uguale in tutta la scena. `lighting` serve solo per la sorgente specifica (candela sul tavolo, insegna al neon).
- Dentro una scena non può piovere in una vignetta e fare sole in quella dopo.
- Gli oggetti importanti mantengono il loro stato finché un'azione non lo cambia (telefono in mano o in tasca, bicchiere pieno o vuoto, occhiali in testa). Annotali in `notes` della scena o nella descrizione della vignetta.
- Nei dialoghi a due, chi sta a sinistra resta a sinistra per tutta la scena, salvo uno stacco voluto (regola dei 180 gradi, flessibile nel fumetto). Per le scene d'azione vedi la sezione 5.
- Nell'ordine dei giorni l'ora va solo avanti: dopo una scena `evening` dello stesso giorno non può venire una scena `morning` senza cambiare `day` o senza didascalia di flashback.

## 5. Lati e direzioni (mappa della scena)
Il modello d'immagine disegna ogni vignetta da sola: se la sceneggiatura non fissa i lati, i personaggi guardano il lettore, gli spari arrivano da dietro e nella vignetta dopo si sparano in avanti, e chi entra in una stanza si ritrova la porta alle spalle. Come al cinema si tira una **linea d'azione** e la camera resta da una parte.

1. **Scrivi la mappa prima delle vignette**, in `staging` della scena, con gli stessi nomi dei personaggi e dei luoghi. Tre cose: la linea (il sentiero, il bancone, il corridoio, la strada tra due gruppi), chi sta a sinistra e chi a destra, e verso dove si va. Esempi:
   - «The trail runs left to right. Monte and Doc ride in from the left; the gunmen fire from the ledges at the upper right, ahead of them. The nurse rides away to the right.»
   - «Saloon: the swinging doors are on the left, the bar along the back wall, the gunmen's table at the right. Jesse enters from the left and walks toward the table.»
2. **Il movimento segue la lettura**: chi avanza verso la meta va da sinistra a destra; chi fugge, torna indietro o arriva come minaccia va da destra a sinistra. Nemici e bersagli restano dal loro lato per tutta la scena.
3. **Sguardi e armi puntano dove la mappa mette il bersaglio.** Chi spara verso i banditi a destra è rivolto a destra; chi viene colpito alle spalle è rivolto dall'altra parte e nella vignetta dopo **si gira**.
4. Per ogni personaggio scrivi `facing` (left, right, front, back): è come il lettore lo vede sullo schermo. Se nella stessa scena passa da left a right o viceversa, l'azione lo deve dire (`turns around to face the ledge`): altrimenti il lettore pensa che sia cambiato il mondo, non lui. `script_save` lo segnala.
5. **Per scavalcare la linea** (cambiare lato della camera) serve una vignetta ponte: un campo lungo dall'alto, una vignetta frontale o di spalle (`front`/`back`), oppure il personaggio che si gira davanti al lettore.
6. **Dialoghi e mappa**: le nuvolette si leggono da sinistra a destra, quindi chi parla per primo sta a sinistra. Se la mappa mette a destra chi apre lo scambio, fai parlare prima l'altro oppure dividi lo scambio su due vignette; `script_save` lo segnala.
7. **Luoghi collegati**: se l'azione passa da un luogo all'altro (dal passo alla cengia sopra il passo, dalla strada al saloon), la mappa dice come sono collegati («the ledge is directly above the pass, on its right wall») e la prima vignetta del luogo nuovo lo mostra.

## 6. Controllo di continuità
Prima della produzione:
1. ogni vignetta ha `sceneId` e ogni scena ha giorno, ora e vestiti dei personaggi principali;
2. i "domani" e "stasera" dei dialoghi tornano con i `day` e i `time` delle scene;
3. ogni giorno nuovo ha una didascalia o due segnali forti;
4. nessun cambio d'abito dentro una scena senza che si veda;
5. ogni giorno nuovo ha vestiti nuovi, adatti all'occasione;
6. luce e meteo coerenti con la scena in ogni vignetta;
7. ogni scena di 3 o più vignette ha la mappa (`staging`), e `facing` di ogni personaggio la rispetta; ogni cambio di lato è un gesto scritto (si gira) o passa da una vignetta ponte.

`script_save` e `scenes_save` restituiscono gli avvisi di continuità che il sistema riesce a trovare da solo: correggili tutti.
