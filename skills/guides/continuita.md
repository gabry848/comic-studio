# Guida: continuità (giorni, ore, vestiti, didascalie)

Come fa la segretaria di edizione al cinema: **prima** si scompone la storia in scene con giorno, ora, luogo e vestiti, **poi** si "gira". Le vignette ereditano lo stato dalla scena, non lo inventano.

## 1. Le scene
Una scena è un luogo in un momento continuo. Cambia scena quando cambia il luogo o quando passa del tempo. Ogni scena (`scenes` in `script_save`, oppure `scenes_save`) ha:
- `id` breve e leggibile: `g1-porto`, `g2-uni-pausa`, `g3-cena-trattoria`;
- `day`: il giorno della storia, 1 = primo giorno. Se nei dialoghi qualcuno dice "domani", la scena che lo realizza ha `day` + 1; "dopodomani" + 2;
- `time`: dawn, morning, midday, afternoon, golden-hour, evening, night. Decide la luce di tutte le vignette della scena: non scrivere in `lighting` una luce in conflitto (niente sole in una scena `night`);
- `locationId`, `label` (titolo per l'autore, in italiano), `weather` se conta;
- `outfits`: per ogni personaggio principale, l'id del vestito che indossa **in tutta la scena** (dal guardaroba; ometti per il vestito principale);
- `notes`: stato di continuità in inglese, se serve: oggetti in mano, capelli bagnati, giacca tolta, trucco.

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
- Nei dialoghi a due, chi sta a sinistra resta a sinistra per tutta la scena, salvo uno stacco voluto (regola dei 180 gradi, flessibile nel fumetto).
- Nell'ordine dei giorni l'ora va solo avanti: dopo una scena `evening` dello stesso giorno non può venire una scena `morning` senza cambiare `day` o senza didascalia di flashback.

## 5. Controllo di continuità
Prima della produzione:
1. ogni vignetta ha `sceneId` e ogni scena ha giorno, ora e vestiti dei personaggi principali;
2. i "domani" e "stasera" dei dialoghi tornano con i `day` e i `time` delle scene;
3. ogni giorno nuovo ha una didascalia o due segnali forti;
4. nessun cambio d'abito dentro una scena senza che si veda;
5. ogni giorno nuovo ha vestiti nuovi, adatti all'occasione;
6. luce e meteo coerenti con la scena in ogni vignetta.

`script_save` e `scenes_save` restituiscono gli avvisi di continuità che il sistema riesce a trovare da solo: correggili tutti.
