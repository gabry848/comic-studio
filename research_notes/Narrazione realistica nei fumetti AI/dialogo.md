# Dialogo realistico nei fumetti (romance / slice-of-life in italiano)

Note per le regole dello sceneggiatore AI e del passaggio "dialogue editor" di Comic Studio.
Caso di riferimento: episodio genovese Gabriele (businessman di San Francisco, yacht) / Maria (studentessa).
Convenzione: in "Cited Findings" solo fatti con fonte; gli esempi italiani do/don't scritti da me stanno in "Inferences" e sono proposte, non citazioni.
Metodo: circa 16 ricerche e letture web (ottobre 2026). Molte fonti di mestiere sono blog o guide di scrittori e letterer, quindi pratica condivisa ma non standard formali: lo indico caso per caso.

## 1. Sottotesto: come far dire ai personaggi meno di quello che intendono

### Takeaway
La pratica condivisa da manuali e guide di sceneggiatura dice che il sottotesto è lo scarto tra ciò che si dice e ciò che si intende. Le tecniche ricorrenti sono quattro: evitare le battute che dichiarano un'emozione, far contraddire le parole dall'azione o dal corpo, girare intorno al tema centrale, usare il silenzio. Nel fumetto il silenzio è una vignetta muta, il che rende la tecnica particolarmente adatta al mezzo.

### Cited Findings
- Il sottotesto è definito come lo spazio tra ciò che il personaggio dice e ciò che intende davvero. Esempio citato: due persone parlano di una prenotazione a cena mentre una sta decidendo se lasciare il matrimonio. — [Final Draft, How to Write Subtext in Dialogue](https://www.finaldraft.com/blog/how-to-write-subtext-in-dialogue); sintesi simile in [StudioBinder](https://www.studiobinder.com/blog/what-is-subtext/)
- Procedura di revisione suggerita: cercare le battute in cui un personaggio dichiara direttamente un'emozione, un'intenzione o un'osservazione sul tema, e per ciascuna chiedersi cosa direbbe se provasse quella cosa ma cercasse di non mostrarla. — [scriptreader.ai, Writing Subtext (Seger)](https://scriptreader.ai/guides/writing-subtext-seger)
- Il linguaggio del corpo può contraddire la battuta: "Sto bene" detto evitando lo sguardo, a braccia conserte, agitandosi. — [StudioBinder](https://www.studiobinder.com/blog/what-is-subtext/)
- Il silenzio e le risposte ritardate possono rivelare più delle parole. Evitare certi argomenti segnala un conflitto sottostante: conta ciò che i personaggi evitano di dire. — [Fiveable, Subtext & Subtlety in Dialogue](https://fiveable.me/advanced-screenwriting/unit-3/subtext-subtlety-dialogue/study-guide/4ZNPQBlqqfYM9xdD); [No Film School](https://nofilmschool.com/subtext-in-screenwriting)
- Avvertenza: l'eccesso di ambiguità confonde il pubblico. Il sottotesto deve chiarire, non oscurare. — [Fiveable](https://fiveable.me/advanced-screenwriting/unit-3/subtext-subtlety-dialogue/study-guide/4ZNPQBlqqfYM9xdD)
- Robert McKee (*Dialogue*, 2016) dedica una sezione ai difetti di contenuto, tra cui "Writing On-the-Nose", insieme a cliché e ripetitività, e ne propone le cure. Esiste un'edizione italiana: *Dialoghi. L'arte di far parlare i personaggi*. — [Indice, ICPL](https://search.icpl.org/Record/1475711); [edizione italiana, IlLibraio](https://www.illibraio.it/libri/dialoghi-larte-di-far-parlare-i-personaggi-nei-film-in-tv-nei-romanzi-a-teatro-9788896450307/)
- Nel fumetto non serve un balloon o una didascalia per spiegare ciò che il disegno mostra già in modo evidente. — [Sapere/Virgilio, Come scrivere un fumetto](https://sapere.virgilio.it/scuola/superiori/lettura-scrittura-produzione-orale/produzione-scritta/come-scrivere-fumetto)

### Inferences
Tecniche operative per l'LLM. Gli esempi sono miei e calibrati sull'episodio.
- **Deviare, cioè rispondere a un'altra domanda.**
  - DON'T: «Non voglio essere una parentesi della tua vacanza.»
  - DO: Lui: «Domani riparti?» / Lei: «Hai già visto il Porto Antico? Fa schifo di sera, è pieno di turisti.» (lei cambia argomento, la paura resta sotto)
- **Agire invece di parlare.**
  - DON'T: «Ho paura di affezionarmi.»
  - DO: vignetta muta, lei restituisce la giacca che lui le aveva prestato, piegata con cura. Lui: «Tienila, fa freddo.» / Lei: «Ho la mia.»
- **Usare un oggetto come tramite.** Un oggetto ricorrente (focaccia, biglietto del traghetto, giacca, libro d'esame) porta il peso emotivo. Esempio: lei ha l'esame giovedì, lui le chiede "che esame è" invece di "posso rivederti". La domanda logistica diventa corteggiamento.
- **Ironia e understatement.**
  - DON'T: «Il tuo mondo è molto diverso dal mio.»
  - DO: «Settantadue metri. Il mio monolocale ne fa trentadue. Bagno compreso.»
- **Battuta e azione in contraddizione.** «Non mi importa.» scritto nel balloon mentre il disegno la mostra che guarda il telefono.
- **Silenzio come battuta.** Almeno una vignetta senza parole nei momenti emotivi chiave. Un balloon con solo «...» va usato con parsimonia.
- **Regola per il dialogue editor:** ogni battuta che contiene "sento / provo / ho paura che / voglio che tu sappia / per me è importante" va segnalata e riscritta come deviazione, azione o oggetto. Si può tenere al massimo una dichiarazione diretta per episodio, nel punto di climax.
- **Contro l'eccesso di ambiguità:** il lettore deve poter capire il sottotesto da almeno un segnale visivo (espressione, gesto, oggetto). Va indicato nella descrizione della vignetta per l'artista o il generatore di immagini.

### Gaps
- Non ho trovato fonti primarie consultabili con esempi di sottotesto specifici del fumetto (Bendis, Moore). Le fonti trovate sono di sceneggiatura cinematografica.

## 2. Economia nei balloon: quante parole per balloon, vignetta e pagina

### Takeaway
Non esiste uno standard unico. Il riferimento più citato è circa 25 parole come tetto per balloon (Moore, Brevoort) e circa 35 parole per vignetta su una pagina da 6 vignette, cioè circa 210 per pagina (regola di Weisinger riportata da Moore). Altri autori usano regole in righe o in frasi. Sono conteggi in inglese: l'italiano è mediamente più lungo, quindi conviene stare più bassi.

### Cited Findings
- Alan Moore, ricordando le regole dell'editor DC Mort Weisinger: massimo 35 parole per vignetta. Con meno vignette se ne possono mettere di più (2 vignette circa 105 parole ciascuna). Balloon oltre 20-25 parole sembrano troppo grandi, e 25 è il limite massimo. Una pagina da 6 vignette arriva quindi a circa 210 parole. Moore conta le parole dei suoi script e critica i balloon che coprono lo sfondo. — [Down the Tubes, Quote Me: Word Counts in Comics by Alan Moore](https://downthetubes.net/quote-me-word-counts-in-comics-by-alan-moore/)
- Tom Brevoort (editor Marvel), commentando una guida Charlton del 1973 che indicava circa 30 parole per balloon: oggi sosterrebbe un massimo di 25 parole per balloon. — [Tom Brevoort blog](https://tombrevoort.com/2021/12/12/the-comic-book-guide-for-the-artist-writer-letterer-2/)
- John Ostrander usa come regola pratica tre righe dattiloscritte per balloon o didascalia. — [ComicMix, Comic Book Math](https://comicmix.com/?p=43277) (da risultato di ricerca, non letto per intero)
- Bill Willingham: un balloon non dovrebbe mai superare due righe di dialogo in Word a 12 punti. — [Bill Willingham Substack, Basic Stuff](https://billwillingham.substack.com/p/basic-stuff) (da risultato di ricerca)
- L'autore di *Empowered* preferisce una sola frase per balloon. — [Empowered comic](https://www.empoweredcomic.com/comic/volume-2-page-136) (da risultato di ricerca)
- Le fonti divergono anche su cosa si conta. Una dispensa di lettering parla di 35 parole per balloon, in contrasto con le 35 per vignetta di Moore. — sintesi della ricerca, fonti in [Down the Tubes](https://downthetubes.net/quote-me-word-counts-in-comics-by-alan-moore/) e [Brinkley Comics](https://brinkleycomics.kit.com/posts/99-of-new-comic-creators-don-t-know-this-about-word-balloons)
- Manualistica italiana (Crippa e Pasini, *Scrivere per il fumetto*; Pasini è autore di Diabolik): nella scrittura dei dialoghi la sintesi è indispensabile, «sforziamoci di dire tanto con poco». — [SoloLibri, recensione](https://www.sololibri.net/Scrivere-per-il-fumetto-Crippa-Pasini.html)
- Convenzioni italiane: chi parla per primo sta a sinistra nella vignetta, il contorno tratteggiato indica voce bassa, il balloon più grande e spigoloso indica urla, e non si spezzano le parole a capo. — [Sapere/Virgilio](https://sapere.virgilio.it/scuola/superiori/lettura-scrittura-produzione-orale/produzione-scritta/come-scrivere-fumetto)

### Inferences
Proposta di regole numeriche per l'italiano, mia sintesi prudente delle fonti:
- **Balloon:** massimo 20 parole italiane, ideale da 4 a 12. Una battuta per balloon, una o due frasi.
- **Vignetta:** massimo 2 o 3 balloon e circa 30 parole in totale. Le vignette d'impatto emotivo hanno 0-5 parole.
- **Pagina:** circa 120-180 parole su 5-6 vignette per romance e slice-of-life. Va bene che sia meno di 210, perché il genere vive di espressioni e pause.
- **Battute lunghe:** dividerle in due balloon collegati, solo se la pausa ha senso drammatico. Esempio: «Settantadue metri.» / «Il mio monolocale ne fa trentadue.»
- **Scambio rapido:** una battuta di risposta per vignetta crea ritmo, e su più vignette lascia spazio all'immagine.
- Il dialogue editor deve contare le parole per balloon e per pagina e segnalare i superamenti.

### Gaps
- Non ho potuto verificare testualmente le indicazioni di *Words for Pictures* (Bendis), *Making Comics* (McCloud), Eisner, Todd Klein, Comicraft o Blambot sui conteggi: le ricerche hanno restituito solo schede del libro.
- Non ho trovato una regola Bonelli documentata su parole per balloon o per vignetta.

## 3. Esposizione: informazioni di background senza "come sai..."

### Takeaway
L'errore "As you know, Bob" consiste nel far dire a un personaggio cose che l'interlocutore sa già, solo per informare il lettore. Le guide concordano su quattro rimedi: legare ogni informazione a un conflitto, distribuirla su più scene, farla emergere da chi davvero non sa, e mostrarla con il disegno. Nel fumetto il disegno e la didascalia di luogo assorbono gran parte dell'esposizione.

### Cited Findings
- "As you know, Bob": un personaggio dice all'altro qualcosa che entrambi sanno, solo per informare il lettore. — [TV Tropes, As You Know](https://tvtropes.org/pmwiki/pmwiki.php/Main/AsYouKnow); [Institute for Writers](https://www.instituteforwriters.com/avoiding-the-as-you-know-bob-s/)
- Ogni battuta deve fare un doppio o triplo lavoro, ed evitare rivelazioni sul naso. — [Goodreads blog, How to Write (and Not Write) Expository Dialogue](https://www.goodreads.com/author_blog_posts/15059329-how-to-write-and-not-write-expository-dialogue)
- Distribuire l'esposizione su più scene e veicolarla con sottotesto e implicazione. — [Fiveable, Exposition Dialogue](https://fiveable.me/introduction-to-screenwriting/unit-6/exposition-dialogue/study-guide/bxPGO3Er7tyrXnv7)
- Usare un personaggio che non sa come destinatario naturale dell'informazione. — sintesi della ricerca, [Erin Dor Press](https://www.erindorpress.com/2015/01/know-bob/)
- Legare tutto ciò che si apprende, in dialogo o in esposizione, a conflitto e personaggio. — [Writing Excuses](https://writingexcuses.com/?p=13576)
- Non serve testo per ciò che il disegno mostra già. — [Sapere/Virgilio](https://sapere.virgilio.it/scuola/superiori/lettura-scrittura-produzione-orale/produzione-scritta/come-scrivere-fumetto)

### Inferences
- **Regola "nessun profilo":** nessun personaggio si presenta elencando dati (città, lavoro, mezzo, possedimenti). Le informazioni arrivano in tre modi:
  1. **Disegno.** Lo yacht ormeggiato si vede, il marchio del cantiere va nella descrizione della vignetta, non nel dialogo.
  2. **Didascalia di luogo e tempo.** Va asciutta, per esempio «Genova, Porto Antico. Ottobre.». Non è narratore onnisciente.
  3. **Attrito.** L'informazione esce perché qualcuno la contesta o la fraintende.
- Esempi:
  - DON'T: «Vivo a San Francisco. Sono in viaggio sul mio yacht.» / «È un Benetti B.Now di 72 metri.»
  - DO: Lei, guardando lo yacht: «Quello è tuo?» / Lui: «Della società.» / Lei: «Ah be', allora.» (lo status emerge, insieme alla reticenza di lui e all'ironia di lei)
  - DO: un'amica di Maria al telefono: «Ma l'americano? Quello della barca?» / Maria: «Non è americano.» / «Ha la barca, è americano.»
- **Logistica una volta sola:** un'informazione di orario o luogo (il "rientro alle cinque") si dice una volta. Poi, se serve, si richiama con un'immagine (orologio, sirena del traghetto) o diventa posta in gioco: «Sono le cinque meno dieci.» detto in un momento di tensione. Il dialogue editor deve segnalare ogni informazione logistica ripetuta più di una volta senza funzione drammatica.
- **Dosaggio:** al massimo un fatto di background per scena, e solo se serve alla scena stessa.

### Gaps
- Nessuna fonte specifica sull'uso delle didascalie nel fumetto italiano contemporaneo (per esempio prassi Bonelli sulle didascalie di luogo).

## 4. Voci distinte per personaggio

### Takeaway
McKee sostiene che una voce distinta significa scelte di vocabolario, sintassi e ritmo che solo quel personaggio userebbe, e che l'originalità parte dal vocabolario. Per un LLM questo si traduce in una "scheda voce" vincolante per ogni personaggio, con tratti misurabili e verificabili in revisione.

### Cited Findings
- McKee, *Dialogue*, capitolo "Character-Specific Dialogue": vocabolario e caratterizzazione, cultura e caratterizzazione, principio del dialogo specifico del personaggio. — [Indice, ICPL](https://search.icpl.org/Record/1475711)
- Sintesi della tesi di McKee: ogni personaggio ha scelte lessicali, sintassi e ritmo propri, e l'originalità parte dal vocabolario. — [pdfroom, scheda del libro](https://pdfroom.com/books/dialogue-the-art-of-verbal-action-for-page-stage-and-screen/LvgB6KekgDw) (fonte aggregatrice, da trattare con cautela)
- Kirkus: il libro contrappone dialoghi fedeli al personaggio a dialoghi generici e prevedibili. — [Kirkus Reviews](https://www.kirkusreviews.com/book-reviews/robert-mckee/dialogue-art)

### Inferences
Scheda voce proposta. I campi sono una mia sintesi operativa.
- **Campi:** registro (formale, medio, colloquiale), lunghezza media della frase, parole e espressioni ricorrenti (2-3 al massimo), cose che il personaggio non dice mai, come scherza, come evita i conflitti, interferenze linguistiche, rapporto con le domande (risponde, svia, contrattacca).
- **Esempio Gabriele** (parla italiano bene ma non è madrelingua di Genova, o è italo-americano: da decidere nella bibbia della storia):
  - frasi brevi e pratiche, abituato a decidere
  - qualche inglesismo di lavoro messo a fuoco, non a caso
  - non parla mai di soldi in modo diretto: minimizza («della società»)
  - reagisce al disagio con domande
- **Esempio Maria** (studentessa genovese):
  - colloquiale, frasi spezzate, ironia secca e "mugugno"
  - usa segnali discorsivi ("vabbè", "cioè", "dai", "ma figurati")
  - non ammette di essere colpita: sposta tutto sul ridicolo
  - eventuale tocco ligure raro (vedi sezione 5)
- **Test di revisione:** coprire i nomi. Se non si capisce chi parla in 2-3 battute, le voci non sono distinte. Ogni personaggio secondario (amica, collega, padre) riceve almeno un tratto verbale riconoscibile.
- **Divieto:** nessuna battuta può essere scambiata tra due personaggi senza perdere senso.

### Gaps
- Non ho trovato schede voce pubblicate da editor di fumetto o esempi di "voice sheet" professionali specifici.

## 5. Italiano parlato naturale ed errori dell'italiano "tradotto"

### Takeaway
L'italiano parlato reale usa dislocazioni (a sinistra e a destra), segnali discorsivi, ellissi e un registro misto con tratti regionali. Il principale rischio per un LLM è il "doppiaggese": calchi dall'inglese e formule fisse da doppiaggio percepite come innaturali. Zerocalcare mostra che un parlato fortemente regionale ("scrivo come parlo") può funzionare a livello nazionale, ma divide i lettori sulla comprensibilità.

### Cited Findings
- La dislocazione stacca un costituente e lo porta prima del verbo con un pronome di ripresa ("La focaccia la prendo io"). È tratto tipico del parlato. Riferimento standard: voce "Dislocazioni" di Faloppa nell'*Enciclopedia dell'italiano* Treccani (2010, pp. 385-389). — [Bollettino Itals, aprile 2020](https://www.itals.it/sites/default/files/pdf-bollettino/aprile2020/Chekalil.pdf); [Reading University, record della voce](https://centaur.reading.ac.uk/26249)
- Esiste letteratura sulle costruzioni marcate a sinistra come risorse interazionali nel parlato italiano, incluso l'uso dei segnali discorsivi che le accompagnano. — [Bonetto, tesi LMU München 2013](https://edoc.ub.uni-muenchen.de/17981/1/Bonetto_Elena.pdf)
- Registri dell'italiano (aulico, colto, medio, colloquiale, familiare, popolare): alcune forme sono tollerate nel parlato ma non nei registri alti. — [La Crusca e i registri (PDF)](https://is.muni.cz/el/phil/jaro2011/IJIB552/LA_CRUSCA_E_I_REGISTRI.pdf?lang=cs)
- La Crusca (*Giusto, sbagliato, dipende*) accetta "ma" con valore limitativo, non solo avversativo. — [Money.it](https://www.money.it/accademia-crusca-nuove-regole-lingua-italiana-novita)
- **Doppiaggese:** neologismo del settore per una lingua con forte presenza di calchi, a volte con errori, e registri inadeguati al personaggio. Esempi documentati:
  - "realizzare" usato per "rendersi conto"
  - "assolutamente sì" usato per "certamente"
  
  Molti di questi calchi sono entrati nel parlato comune. — [Wikipedia, Doppiaggese](https://en.wikipedia.org/wiki/Doppiaggese)
- Una tesi UniTo verifica se le "routines traduttive", cioè formule fisse e ripetitive del doppiaggio, siano ancora percepite come innaturali. Una tesi UniBo tratta il doppiaggese come "oralità prefabbricata". — [UniTo](https://unitesi.unito.it/handle/20.500.14240/7609); [UniBo, Cavedine](https://amslaurea.unibo.it/id/eprint/23625/1/Arianna_Cavedine_Tesi.pdf)
- Zerocalcare: l'oralità finta della *Profezia dell'armadillo* è un misto di italiano standard ed espressioni romanesche ("scrivo come parlo"). Nella serie Netflix il romanesco ha suscitato polemiche sulla comprensibilità, e l'autore ha difeso una lingua più diretta e vicina a quella realmente usata. — [Movieplayer](https://movieplayer.it/news/strappare-lungo-i-bordi-zerocalcare-commenta-twitter-polemiche_106607/); [Linkiesta](https://www.linkiesta.it/2021/11/zerocalcare-strappare-lungo-bordi-netflix/); [Rodriguez Abella, studio su traduzione e romanesco (Kobane Calling)](https://revistas.usp.br/italianistica/en/article/view/223768)
- **Genovese:**
  - "belin" è l'intercalare genovese per eccellenza. È volgare in origine (organo maschile) ma esprime sorpresa, sconforto o scherno a seconda del tono.
  - "mugugno" indica il brontolio, la lamentela borbottata, ed è entrato in italiano dal genovese.
  - "abelinato" vuol dire sciocco, tonto.
  
  Le grafie variano tra fonti. — [Babbel, Genoese words](https://www.babbel.com/en/magazine/genoese-words-and-phrases); [Guida di Genova](https://www.guidadigenova.it/en/?p=70); [Il Giornale, "abelinato"](https://www.ilgiornale.it/news/crisi-sanremo-abelinato.html); [UniGe, su mugugno](https://iris.unige.it/retrieve/e268c4c9-f135-a6b7-e053-3a05fe0adea1/gjx018.pdf)
- Nota di disaccordo: Italysegreta dà a "mugugno" anche il senso di "pasticcio, accozzaglia", non confermato dalle altre fonti. — [Italysegreta](https://italysegreta.com/it/come-parlare-ligure/)

### Inferences
Tratti da usare, con esempi miei:
- **Dislocazione:** «La giacca te la ridò domani.» / «Ce l'hai un accendino?» / «Lo sapevo, che finiva così.»
- **Segnali discorsivi** (massimo 1 per balloon, non in ogni battuta): "cioè", "dai", "mah", "boh", "vabbè", "insomma", "tipo", "no?" in coda, "eh".
- **Ellissi:** «Domani?» / «Vediamo.» invece di «Ci vediamo domani?» / «Vedremo se sarà possibile.»
- **Interruzioni:** balloon che finisce con trattino o puntini («Il punto è che io—») e risposta che si sovrappone. Usarle 1-2 volte per scena.
- **Ripetizioni ed eco:** «Bella barca.» / «Bella barca? Tutto qui?» L'eco è un'arma di schermaglia.
- **Understatement e litote:** «Non è male.» per "è bellissimo", «Poteva andare peggio.»
- **"Che" polivalente** («Vieni, che ti offro un caffè»), "ci" attualizzante («c'ho»). Il secondo è da usare solo nei personaggi molto colloquiali e mai in didascalia.
- **Colore genovese**, al massimo 1-2 tocchi per episodio e solo in bocca a personaggi liguri:
  - "belin" come esclamazione (è volgare, quindi va valutato per il tono della storia)
  - "mugugnare"
  - il riferimento alla focaccia o al "giro in centro storico"
  - eventualmente "abelinato" in tono affettuoso o scherzoso
  
  Gabriele non usa genovese, al più lo storpia, e questo diventa un momento di schermaglia.

Lista nera anti-doppiaggese e anti-libresco per il dialogue editor. È mia compilazione; solo "realizzare" e "assolutamente sì" hanno fonte.
- "realizzare" nel senso di capire
- "assolutamente sì/no"
- "Che diavolo...?"
- "Dannazione!"
- "Amico" come vocativo
- "Hey"
- "Ok, ascolta..."
- "Ha senso?"
- "Sei serio?"
- "Ti ho preso" (I got you)
- "Prenditi cura di te"
- "Sono fiero di te"
- "Ci sto lavorando"
- "Non è ciò che sembra"
- uso costante del passato remoto e del congiuntivo impeccabile nel parlato giovanile
- forme come "egli/ella/esso" nel dialogo
- dialoghi senza contrazioni o dislocazioni

Altri tratti da evitare:
- pronomi soggetto espliciti ovunque («Io penso che tu sia...»), che sono un calco dall'inglese
- la cortesia negoziale da terapia: «Hai tutto il diritto di cambiare idea», «Rispetto i tuoi confini», «Grazie per avermelo detto». È lessico psicologico angloamericano, raro nel parlato italiano spontaneo.

### Gaps
- Non ho potuto leggere direttamente le voci Treccani o le schede della Crusca sui segnali discorsivi e sul "che" polivalente: le ricerche hanno restituito solo citazioni secondarie.
- Nessuna fonte trovata su prassi documentate di Sclavi o Recchioni per i dialoghi, né su manuali di Scuola Romana dei Fumetti o Scuola Comics.
- "Che diavolo" e le altre voci della mia lista nera, salvo i due esempi citati, non sono verificate da fonti.

## 6. Mestiere del romance: slow burn, tensione, push-pull, ostacoli

### Takeaway
Il modello più diffuso tra gli autori romance è *Romancing the Beat* di Gwen Hayes. Prevede 20 beat raggruppati in 4 fasi, con una dinamica push-pull e una fase di ritirata in cui i protagonisti si respingono attivamente. La trama esterna deve essere intrecciata all'arco romantico e al suo servizio. Le fonti trovate non trattano esplicitamente la differenza tra "comunicazione sana sterile" e melodramma: quella parte resta un'inferenza.

### Cited Findings
- *Romancing the Beat* (2016): 20 beat in 4 fasi. Tra le fasi c'è una "ritirata" in cui i personaggi si respingono attivamente. — [Plottr, Romancing the Beat template](https://plottr.com/romancing-the-beat-template/); [StorytellingDB](https://storytellingdb.com/romancing-beat/)
- Trama esterna e tema vanno intrecciati all'arco romantico, non viceversa. — [Megan Beth Davies, Writer Cliff Notes](https://meganbethdavies.substack.com/p/writer-cliff-notes-romancing-the)
- Hayes lo presenta come una "ricetta", non un sistema rigido. Un recensore lo trova simile a Save the Cat ma dilatato per il ritmo push-pull del romance. — [Smut Report, recensione](https://smutreport.com/2023/02/16/review-romancing-the-beat-by-gwen-hayes-2016/)
- Le fonti divergono sui nomi esatti delle fasi. Per i nomi autorevoli va consultato il libro. — sintesi della ricerca

### Inferences
- **Ostacoli persistenti:** l'ostacolo centrale (lui riparte, mondi diversi, lei ha esami e una vita a Genova) non si risolve in una vignetta né in un episodio. Regola: un conflitto aperto in un episodio può chiudersi solo dopo almeno un beat di ritirata.
- **Push-pull nelle battute:** alternare avvicinamento e frenata nella stessa scena.
  - Lui: «Domani c'è vento, ma potremmo uscire in barca.» / Lei: «Ho lezione.» / Lui: «A che ora finisce?» / Lei: «...Alle due.»
  - La resistenza è verbale, l'apertura è nei puntini e nell'ora concessa.
- **Banter reale:** si basa su prese in giro, sfide, piccole scommesse, prendere alla lettera, eco ironica. Non si basa su complimenti espliciti. I complimenti diretti sono rari e pesano proprio perché rari.
- **Consenso senza "comunicazione da manuale":** il consenso si esprime con l'azione e con battute di personaggio, non con formule negoziali.
  - DON'T: «Hai tutto il diritto di cambiare idea.»
  - DO: lui si ferma, lei lo tira per la giacca. Oppure lei: «Se mi baci, poi non lamentarti.»
- **Fraintendimento fatto bene vs male.** Bene: nasce dal carattere (orgoglio di lei, reticenza di lui) e da informazioni parziali plausibili. Male: si risolverebbe con una frase che nessuno dice senza motivo. Regola: ogni fraintendimento deve avere una ragione di personaggio per cui non viene chiarito subito.
- **Né melodramma né terapia:** niente monologhi sui sentimenti e niente scuse simmetriche e immediate. Le riconciliazioni passano da gesti (lui torna con due focacce) più che da discorsi.

### Gaps
- Nessuna fonte consultata specificamente su "healthy communication" vs tensione nel romance, né su banter di corteggiamento. Non ho letto direttamente i 20 beat di Hayes con le loro definizioni.

## 7. Conflitto e costruzione della scena

### Takeaway
Pratica largamente condivisa nella sceneggiatura: entrare nella scena il più tardi possibile e uscirne appena l'obiettivo è raggiunto o cambia l'emozione. Ogni scena va costruita attorno al suo "punto caldo" di conflitto. L'attribuzione a William Goldman è comune ma contesa (alcuni citano Syd Field).

### Cited Findings
- Goldman consigliava di entrare nella scena all'ultimo momento possibile e di costruirla attorno al suo "hot spot", cioè il conflitto centrale. — [Wyrdsmiths/Kelly McCullough, Late Entry](https://kellymccullough.com/late-entry/); [Scott Myers, Go Into The Story (PDF)](https://movieintheair.com/wp-content/uploads/2022/06/Screenwriting-Mantra-Enter-Late-Exit-Early-by-Scott-Myers-Jun-2022-Go-Into-The-Story.pdf)
- «Appena l'obiettivo della scena è raggiunto, esci.» — [Cyber Film School, Enter Late Leave Early](https://cyberfilmschool.com/enter-late-leave-early/)
- No Film School attribuisce invece il principio a Syd Field: l'attribuzione è contesa. — [No Film School](https://nofilmschool.com/start-late-leave-early)
- Critica e raffinamento: entrare con il conflitto e uscire quando c'è un cambiamento emotivo. — [Stage32, Sebastian Tudores](https://new-cdn-origin.stage32.com/post/3850612823293964156)

### Inferences
- **Modulo scena obbligatorio** per lo sceneggiatore AI, prima di scrivere il dialogo:
  1. chi vuole cosa
  2. cosa glielo impedisce
  3. che cosa cambia tra inizio e fine (valore emotivo o relazionale)
  4. prima e ultima vignetta
  
  Se il punto 3 è vuoto, la scena si taglia o si fonde con un'altra.
- **Tagliare le scene di logistica** (accordi su orari, saluti, "allora ci vediamo alle cinque"). Si sostituiscono con una didascalia o con lo stacco: si apre direttamente sull'incontro già in corso.
- **Niente saluti e convenevoli** in apertura di scena. Si entra a metà frase o a metà azione.
- **Uscire su una battuta aperta o su un'immagine**, non su riepiloghi o accordi presi.
- **Conflitti che non si risolvono nella vignetta stessa.** Almeno una scena per episodio deve finire con il conflitto ancora aperto.

### Gaps
- Nessuna fonte specifica sulla costruzione della scena nel fumetto (per esempio la gestione della pagina e del "giro pagina" come uscita anticipata). È un tema da approfondire con fonti Bonelli o del fumetto americano.

## 8. Checklist pratica di revisione dei dialoghi (passaggio "dialogue editor")

### Takeaway
La checklist traduce le sezioni precedenti in controlli verificabili. Le soglie numeriche derivano da Moore e Brevoort, adattate e abbassate per l'italiano; il resto è sintesi operativa (inferenza) delle fonti citate sopra.

### Cited Findings
- Massimo circa 25 parole per balloon e circa 35 per vignetta su 6 vignette (Moore/Weisinger). — [Down the Tubes](https://downthetubes.net/quote-me-word-counts-in-comics-by-alan-moore/)
- Cercare ed eliminare le battute che dichiarano emozioni o intenzioni. — [scriptreader.ai](https://scriptreader.ai/guides/writing-subtext-seger)
- McKee individua tra i difetti di contenuto on-the-nose, cliché e ripetitività. — [ICPL](https://search.icpl.org/Record/1475711)
- Non duplicare con testo ciò che il disegno mostra. — [Sapere/Virgilio](https://sapere.virgilio.it/scuola/superiori/lettura-scrittura-produzione-orale/produzione-scritta/come-scrivere-fumetto)
- Calchi da doppiaggese da evitare ("realizzare", "assolutamente sì"). — [Wikipedia, Doppiaggese](https://en.wikipedia.org/wiki/Doppiaggese)

### Inferences
Checklist proposta, da eseguire per ogni pagina e scena.
1. **Conteggio.** Balloon oltre 20 parole: dividere o tagliare. Pagina oltre circa 180 parole: tagliare. Vignetta con più di 3 balloon: ridistribuire.
2. **Scena.** Ha un desiderio, un ostacolo e un cambiamento? Se no, va tagliata o fusa. Entra tardi ed esce presto? Niente saluti né accordi logistici in coda.
3. **On-the-nose.** Segnalare le battute con verbi di sentimento dichiarato e formule da terapia («ho bisogno che tu...», «i miei confini», «hai tutto il diritto», «grazie per la sincerità»). Riscriverle come deviazione, azione, oggetto o ironia. È ammessa al massimo una dichiarazione diretta per episodio, nel climax.
4. **Esposizione.** Segnalare autopresentazioni stile profilo e dati tecnici (modelli, metrature, nomi di cantieri) nel dialogo. Spostarli nel disegno o nella didascalia, oppure farli emergere da un attrito.
5. **Ripetizioni.** Ogni informazione logistica (orari, luoghi, appuntamenti) compare al massimo una volta in dialogo. Le ripetizioni sono ammesse solo se cambiano funzione, cioè diventano posta in gioco o battuta.
6. **Voci.** Test dei nomi coperti. Ogni personaggio rispetta la sua scheda voce (registro, lunghezza frase, tic, cose che non dice). Due personaggi non usano gli stessi segnali discorsivi.
7. **Parlato.** In ogni scena c'è almeno un tratto del parlato tra dislocazione, ellissi, interruzione, segnale discorsivo ed eco. Nessuna voce della lista nera anti-doppiaggese.
8. **Cortesia.** Non tutti sono gentili e accomodanti. Almeno un personaggio per scena oppone resistenza, ironia o malumore ("mugugno").
9. **Conflitto.** I conflitti aperti non si risolvono nella stessa vignetta o pagina. Le riconciliazioni passano da gesti.
10. **Silenzio.** Almeno una vignetta muta o quasi muta nelle scene emotive, con l'emozione descritta per il disegno.
11. **Colore locale.** Al massimo 1-2 regionalismi per episodio, coerenti con chi parla. Niente cartolina turistica nel dialogo («Genova è famosa per...»).
12. **Lettura ad alta voce.** Ogni battuta deve poter essere detta da una persona reale in quella situazione. Se suona come un messaggio scritto o una mail, va riscritta.

### Gaps
- La checklist non è stata validata su output reali di Comic Studio. Andrebbe testata riscrivendo l'episodio genovese e confrontando le versioni.
