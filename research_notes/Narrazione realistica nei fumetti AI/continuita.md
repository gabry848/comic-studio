# Continuità nei fumetti AI: timeline, giorno/notte, guardaroba, oggetti di scena, didascalie di tempo e luogo

Contesto: episodio Comic Studio di 40 pagine, romance su più giorni a Genova. C'è una sola didascalia temporale. Gli outfit cambiano a caso dentro una stessa scena e il protagonista maschile indossa lo stesso outfit per giorni. Nel modello dati non esiste un campo giorno/ora per scena. Obiettivo: linee guida operative e uno schema dati minimo.

## 1. Come la segretaria di edizione (script supervisor) e il reparto costumi tracciano la continuità

### Takeaway
Nel cinema la continuità poggia su una sola struttura, la scomposizione della sceneggiatura. A ogni scena si assegnano un "giorno di racconto" (story day / script day, notato D o N più un numero), un luogo, il cast, gli oggetti di scena, il costume e il trucco. Il reparto costumi ne ricava il costume plot: una tabella personaggio × scena che dice cosa indossa ciascuno. Il costume cambia quando cambia il giorno di racconto, non da una vignetta all'altra.

### Cited Findings
- I giorni di racconto ("story days") sono "la timeline della sceneggiatura". Un nuovo giorno comincia quando la scena passa a un momento successivo della storia, per esempio da NIGHT a DAY. Si chiamano anche script days o dramatic days. — [StudioBinder, How to mark story days](https://studiobinder.com/blog/how-to-mark-story-days)
- StudioBinder elenca i reparti toccati dai giorni di racconto: segretaria di edizione, scenografia, attrezzeria, costumi, trucco e parrucco. Scrive che "characters' clothes change with each story day" (i vestiti dei personaggi cambiano a ogni giorno di racconto). Consiglia di marcare i giorni di racconto nella scomposizione, insieme ai tag di oggetti di scena e costumi. — [StudioBinder](https://studiobinder.com/blog/how-to-mark-story-days)
- Gli script day si numerano in ordine cronologico partendo da Script Day 1, e si saltano i giorni senza scene. Flashback e sogni vanno a parte come X1, X2… Ogni scena riceve anche una "scene time", cioè l'ora precisa. Data e ora guidano costumi e scenografia (orologi, calendari, ferite, cambi di costume tra un giorno e l'altro) e anche la luce (per esempio un sole basso la sera). Le stabilisce l'aiuto regista insieme al regista. — [Yamdu, Script Days and Scene Days](https://yamdu.com/en/learn/preproduction/script-days-and-scene-days/)
- Anche il contesto emotivo dipende dal tempo trascorso. Un attore recita in modo diverso se dalla scena precedente sono passate due ore o due giorni. — [Yamdu](https://yamdu.com/en/learn/preproduction/script-days-and-scene-days/)
- Colonne tipiche della continuity breakdown: numero di scena, giorno di racconto, luogo, personaggi, oggetti di scena chiave, note costume, note trucco, durata stimata, note. Se i giorni di racconto della segretaria non coincidono con l'ordine del giorno di produzione, gli attori arrivano sul set con il costume sbagliato. — [Stage32, How to Prep as a Script Supervisor](https://www.stage32.com/blog/3257) (dettagli presi dallo snippet di ricerca; il fetch diretto della pagina ha restituito solo la navigazione del sito)
- L'intestazione di scena può suggerire il momento ("Morning"), ma spesso il giorno di racconto si ricava da dialoghi ed eventi. — [Stage32](https://www.stage32.com/blog/3257) (dallo snippet)
- Il costume plot (o breakdown plot) è organizzato così. Intestazione con personaggio e attore. Colonne: Scene; Day, che è il giorno di racconto marcato con D (day) o N (night); Scene Information (luogo, breve azione, costume in grassetto); Long Description (ogni capo, nel dettaglio). Se il costume base resta lo stesso per tutta la scena, in Scene Information si annotano solo gli accessori. Gli accessori vanno specificati (per esempio cappuccio su o giù) ed evitate etichette vaghe come "camicetta rossa". Le tabelle stampate finiscono nella "Wardrobe Bible" sul set. — [Tiana's Costumes, All about breakdown plots](https://tianascostumes.blogspot.com/2019/05/all-about-breakdown-plots-and-costume.html)
- Il costume plot serve a seguire i cambi d'abito scena per scena ed è condiviso tra costumista, wardrobe supervisor e direttore di scena. — [StageAgent, Costume Plot](https://stageagent.com/resources/templates/costume-plot)
- Le "change sheets" dei costumi del film *Mabo* (archivio NFSA) sono organizzate per scena, giorno, informazioni di scena, note sul cambio e descrizione del costume. — [NFSA, Mabo change sheets](https://pro.nfsa.gov.au/titles/0NWZ2DHD)
- Il compito dello standby costumi è vestire l'attore con la "fase" di costume giusta per lo script day e l'azione. Ogni cambio di ciascun personaggio si registra ogni giorno in un sistema come SyncOnSet. Lo standard UK prevede di confrontare l'aspetto degli attori con la costume continuity breakdown. — [ScreenSkills, standby costume assistant](https://screenskills.com/skills-checklists/scripted-film-and-tv/costume-department/standby-costume-assistant-skills); [UK NOS SKSQ3, costume breakdown](https://www.ukstandards.org.uk/en/nos-finder/SKSQ3/create-the-costume-breakdown-for-a-production); [UK NOS SKSQ13](https://www.ukstandards.org.uk/en/nos-finder/SKSQ13/oversee-and-maintain-costume-continuity)
- Si tiene un log fotografico di continuità costumi per poter rivestire un attore uguale dopo la pausa pranzo o un cambio di scena. — [Frank Beddor](https://frankbeddor.com/?p=5765)
- Celtx ha un campo "Dramatic Days" in cui a ogni scena si assegna il numero del giorno drammatico. — [Celtx support](https://support.celtx.com/hc/en-us/articles/218880738)
- In Italia le case di produzione usano software di story-mapping per registrare date, luoghi ed età dei personaggi, così da ridurre gli errori di continuità. — [Cinemaitaliano.info](https://www.cinemaitaliano.info/news/86585/cinema-e-tv-la-continuit-narrativa-nei-prodotti.html)
- Sulla scomposizione per scena dal punto di vista del continuity supervisor c'è il capitolo "Scene Breakdown" del manuale *Continuity Supervisor* (4ª ed., Avril Rowlands), di cui ho visto solo l'indice. — [O'Reilly](https://oreilly.com/library/view/continuity-supervisor-4th/9780240516134/19_chapter12.html)

### Inferences
- La notazione D1/N1/D2… (giorno di racconto più giorno o notte) è la più compatta da adottare. È coerente con la colonna "Day D/N" del costume plot e con la numerazione degli script day.
- L'equivalente fumettistico del costume plot è una tabella `scena × personaggio → outfitId`. Il "numero di cambio" del cinema corrisponde all'`outfitId` usato in una certa scena. Il cambio avviene ai confini di scena.
- Per Comic Studio il valore sta nell'ordine delle operazioni del cinema: prima la scomposizione (scene, giorni, luoghi, outfit), poi la "ripresa" (la generazione delle vignette). Le vignette leggono lo stato dalla scena, non lo inventano.

### Gaps
- Non ho trovato una fonte autorevole online che definisca la notazione "change 1 / change 2" dei costumi (l'uso è diffuso nella pratica, ma qui non è verificato). Non ho trovato nemmeno la sintassi esatta "D1/N1" in un manuale; la colonna D/N è documentata da Tiana's Costumes.
- Non ho potuto consultare il libro di Pat P. Miller, *Script Supervising and Film Continuity*, né risorse italiane specifiche sulla segretaria di edizione: la ricerca "giorni di racconto" non ha dato definizioni.

## 2. Come sceneggiatori ed editor di fumetti gestiscono la continuità

### Takeaway
Nei fumetti la continuità si regge sulla "bibbia" (schede personaggio, model sheet, storia) e sul controllo dell'editor. Le fonti online sulle pratiche concrete di Bonelli, Marvel e DC sono scarse. Il caso documentato meglio è l'Official Handbook of the Marvel Universe, una "bibbia" enciclopedica nata per tenere coerenti personaggi e storie tra testate diverse.

### Cited Findings
- L'Official Handbook of the Marvel Universe nasce da un'idea dell'Editor-in-Chief Jim Shooter e fu realizzato da Mark Gruenwald. Cataloga personaggi, luoghi e oggetti per mantenerne la coerenza. Uscì su fogli sciolti da tenere in un raccoglitore, così le voci si potevano aggiornare. — [Marvel Codex](https://marvelcodex.com/official_handbook_of_the_marvel_universe); [Jim Shooter blog](https://jimshooter.com/2011/10/secret-origin-of-official-handbook-of_12.html/); [Kleefeld on Comics](https://www.kleefeldoncomics.com/2017/10/on-history-no-more-handbooks.html)
- I retcon rendono superate le voci vecchie, quindi la bibbia va mantenuta come documento vivo. — [Marvel Codex](https://marvelcodex.com/official_handbook_of_the_marvel_universe)
- Nei fumetti AI la reference sheet del personaggio va costruita prima delle vignette: viste frontale, laterale e posteriore, codici hex di capelli, occhi e outfit, segni distintivi, espressioni. Va trattata come verità di riferimento e passata come immagine, non solo come testo. — [DEV, AI manga consistency checklist](https://dev.to/lidevtools/the-ai-manga-consistency-checklist-5-lessons-from-100-pages-3g64) (blog di un praticante, in parte promozionale)

### Inferences
- Per Comic Studio la "bibbia della storia" esistente (story_get) è il posto naturale per due cose: un wardrobe sheet per personaggio (outfit con id, descrizione, occasione d'uso, reference image) e una timeline delle scene.
- Il ruolo "continuity supervisor" corrisponde al controllo dell'editor: verifica a valle della sceneggiatura e prima della generazione, poi una revisione delle vignette generate.

### Gaps
- Non ho trovato fonti online verificabili sulle procedure di continuità della redazione Bonelli (didascalie, schede personaggio, controlli redazionali) né su checklist formali degli editor Marvel o DC. Servirebbero interviste o manuali di sceneggiatura italiani, per esempio di Boselli o di altri autori Bonelli.

## 3. Didascalie di tempo e luogo, e quando bastano gli elementi visivi

### Takeaway
La didascalia di tempo o luogo è il modo più netto per segnalare un salto, ma va dosata. Molti salti si segnalano anche, o solo, con indizi visivi: un'inquadratura d'ambientazione (establishing shot), un cambio di luce, un cambio d'abito, un oggetto di scena. Lo stile più diffuso è un riquadro con testo corsivo nel font dei dialoghi. Le transizioni scena-a-scena di McCloud sono proprio quelle che chiedono un segnale.

### Cited Findings
- Blambot distingue quattro tipi di didascalia: Location & Time, Internal Monologue, Spoken, Editorial. Quelle di luogo e tempo possono usare il font dei dialoghi solo dentro un riquadro e in corsivo; si usano anche font sans-serif squadrati, a volte minuscoli o con capolettera. — [Blambot, Comic Book Grammar & Tradition](https://blambot.com/articles_grammar.shtml)
- Le didascalie servono tipicamente a stabilire tempo o luogo, a portare una voce narrante identificata o a riportare una voce fuori campo. Va fissata una convenzione coerente, perché un riquadro da solo non dice di chi è la voce. — [LlamaGen, dialogue vs caption](https://llamagen.ai/guides/comic-dialogue-vs-caption) (guida di un vendor)
- Jesse Hamm (rubrica Comic-Con Toucan) elenca dieci modi per segnalare un salto di tempo o luogo:
  1. didascalia: inequivocabile, ma può risultare invadente o "corny" e rallentare il ritmo;
  2. establishing shot senza personaggi, spesso con un balloon che sale dall'ambiente;
  3. establishing shot con il personaggio;
  4. cambio d'abito o d'aspetto del personaggio: dipende dal fatto che il lettore se ne accorga, e spesso serve l'aiuto del dialogo;
  5. nuova luce, da chiaro a scuro o viceversa, che segnala subito il passaggio giorno/notte;
  6. azione incongrua con il contesto;
  7. elemento incongruo in primo piano;
  8. un nuovo oggetto che implica il luogo (lo spazzolino → bagno);
  9. stessa posa su sfondo nuovo;
  10. establishing shot spezzato su più vignette.

  — [Comic-Con Toucan, Carousel 007 "Meanwhile back on the ranch"](https://www.comic-con.org/toucan/carousel-007-meanwhile-back-on-the-ranch/)
- Consigli di sceneggiatura: almeno un establishing shot per scena, con l'informazione chiave idealmente nella prima vignetta della nuova scena. L'establishing shot dice cosa c'è nella scena e quando, cioè se il tempo è cambiato rispetto alla scena precedente. — [ComixTribe, establishing shots](https://www.comixtribe.com/?p=211); [r/comic_crits wiki, page layout advice](https://twt.omada.cafe/r/comic_crits/wiki/resources/page_layout_advice)
- Altri indizi non verbali del tempo che passa: un orologio, il titolo di un giornale con la data, l'aspetto cambiato di un personaggio. — [adact.me, scene to scene transition](https://old.adact.me/post/scene-to-scene-transition-in-comics)
- Le sei transizioni di McCloud. Moment-to-moment: passa pochissimo tempo. Action-to-action: un soggetto in una sequenza d'azione. Subject-to-subject: cambia soggetto nella stessa scena. Scene-to-scene: salto significativo di tempo o spazio. Aspect-to-aspect: più punti di vista dello stesso momento, il tempo è sospeso. Non-sequitur: nessun legame logico. — [Middlebury MIDDMedia, Closure in comics](https://mediawiki.middlebury.edu/wiki/MIDDMedia/Closure_in_comics); [Hooded Utilitarian, Gavaler](https://hoodedutilitarian.com/?p=67985)
- Critiche alla classificazione: le categorie si sovrappongono (scene-to-scene contro aspect-to-aspect; moment contro action). I fumetti occidentali privilegiano l'action-to-action, il manga usa più moment-to-moment e aspect-to-aspect. — [Hooded Utilitarian](https://hoodedutilitarian.com/?p=67985); sintesi dei risultati di ricerca

### Inferences
- Regola operativa per Comic Studio: ogni transizione scene-to-scene deve portare almeno un segnale (didascalia, establishing shot, cambio di luce, cambio d'abito o oggetto). Quando cambia il giorno (D1→D2) o c'è un salto lungo, serve una didascalia oppure due segnali visivi forti (per esempio establishing shot all'alba più outfit nuovo). Con una sola didascalia in 40 pagine su più giorni, il lettore non può seguire la timeline.
- Stile per le didascalie in italiano: brevi, senza verbo, in corsivo, nel riquadro in alto a sinistra della prima vignetta della scena ("Genova, il giorno dopo", "La sera", "Boccadasse, ore 20", "Due giorni più tardi"). La posizione in alto a sinistra segue l'ordine di lettura; è un'inferenza, nessuna fonte trovata lo prescrive.
- Dentro una scena (moment, action, subject, aspect) le didascalie temporali vanno evitate: il tempo è continuo e i segnali di cambio non devono comparire.

### Gaps
- Non ho trovato una regola documentata sulla posizione della didascalia (alto a sinistra). Non ho trovato passaggi verificabili di Eisner (*Comics and Sequential Art*) sul tempo, né linee guida Bonelli sulle formule "Il giorno dopo" o "Più tardi".

## 4. Logica del guardaroba: quando i personaggi si cambiano

### Takeaway
Nel cinema l'abito si lega al giorno di racconto e all'azione: ogni nuovo giorno porta un cambio, e certe attività (nuotare, una cena elegante, dormire) chiedono un cambio dentro lo stesso giorno. Dentro una scena l'outfit resta fisso. Un cambio a metà scena va mostrato o motivato in vignetta. Nei fumetti AI i cambi vanno dichiarati esplicitamente alla transizione e poi tenuti stabili.

### Cited Findings
- I vestiti dei personaggi cambiano a ogni giorno di racconto. — [StudioBinder](https://studiobinder.com/blog/how-to-mark-story-days)
- La "fase" di costume corrisponde allo script day e all'azione. — [ScreenSkills / sintesi della ricerca](https://screenskills.com/skills-checklists/scripted-film-and-tv/costume-department/standby-costume-assistant-skills)
- Cambi di costume tra script day diversi, e ogni script day in più aumenta i costi dei costumi. — [Yamdu](https://yamdu.com/en/learn/preproduction/script-days-and-scene-days/)
- Se il costume base resta lo stesso per tutta la scena, si annotano solo le variazioni di accessori, con precisione (cappuccio su o giù). — [Tiana's Costumes](https://tianascostumes.blogspot.com/2019/05/all-about-breakdown-plots-and-costume.html)
- Nei fumetti un cambio d'abito o d'aspetto è anche un segnale di salto temporale, ma funziona solo se il lettore lo nota. — [Comic-Con Toucan](https://www.comic-con.org/toucan/carousel-007-meanwhile-back-on-the-ranch/)
- Nella generazione AI il cambio d'abito va specificato esplicitamente alla transizione di storia, e il nuovo outfit va mantenuto stabile nelle vignette successive. — [LlamaGen, consistent comic strip characters](https://llamagen.ai/guides/consistent-comic-strip-characters) (guida di un vendor)

### Inferences
- Regole proposte:
  1. Outfit costante dentro una scena.
  2. Nuovo giorno = nuovo outfit di default, per tutti i personaggi, protagonista maschile compreso. Ripetere un outfit per più giorni richiede una motivazione narrativa (per esempio una divisa).
  3. Cambio dentro lo stesso giorno solo se cambia l'attività o l'occasione: mare/costume, cena/elegante, notte/pigiama, sport. Il cambio coincide con un confine di scena.
  4. Un cambio dentro la scena (togliersi la giacca, entrare in acqua) va mostrato in vignetta o reso esplicito da un'azione. Diventa una sotto-fase della scena (`outfitChanges` con indice di vignetta), non una scelta casuale.
- Realismo per Genova: meteo e stagione (giacca la sera in primavera o autunno), costume da bagno solo in spiaggia o scogliera (Boccadasse, Nervi) e mai in città o a cena, abito più curato per una cena al ristorante.
- Il protagonista maschile con lo stesso outfit per giorni contraddice il segnale "nuovo giorno". Serve un wardrobe sheet anche per lui, con almeno 3-4 outfit.

### Gaps
- Non ho trovato fonti specifiche sulle convenzioni di guardaroba nei fumetti (per esempio uso di cambi d'abito nei manga romance o nei Bonelli). Le regole sopra derivano dalla pratica cinematografica.

## 5. Luce, ambiente, oggetti di scena e direzione di sguardo tra le vignette

### Takeaway
L'ora della scena (scene time) guida la luce: sole basso la sera, interni illuminati di notte. Il cambio di luce è di per sé un segnale di transizione giorno/notte. Gli oggetti di scena chiave vanno tracciati per scena. La regola dei 180 gradi aiuta a mantenere leggibili le posizioni sinistra/destra, ma nei fumetti è una convenzione flessibile.

### Cited Findings
- La luce segue l'ora della scena, per esempio simulando un sole basso la sera. — [Yamdu](https://yamdu.com/en/learn/preproduction/script-days-and-scene-days/)
- Un cambio di luce da chiaro a scuro segnala subito un salto temporale, anche se non cambia nient'altro. — [Comic-Con Toucan](https://www.comic-con.org/toucan/carousel-007-meanwhile-back-on-the-ranch/)
- La continuity breakdown include gli oggetti di scena chiave per scena. — [Stage32](https://www.stage32.com/blog/3257) (snippet); StudioBinder tagga oggetti, costumi e comparse insieme ai giorni di racconto — [StudioBinder](https://studiobinder.com/blog/how-to-mark-story-days)
- La regola dei 180 gradi tiene la camera da un lato dell'asse d'azione tra i personaggi. Romperla per errore fa sembrare che i personaggi si scambino di lato. — [How To Film School, Axis of Action](https://howtofilmschool.com/dictionary/axis-of-action-180-degree-rule/); [LMU Pressbooks, Screen Direction](https://lmu.pressbooks.pub/filmmaking/chapter/screen-direction/)
- Nei fumetti la regola è discussa. Le vignette sono statiche e di forma variabile, quindi è utile ma non vincolante. Nelle critiche di sceneggiatura i personaggi che passano da sinistra a destra tra una vignetta e l'altra vengono segnalati come errore. — [Comics Commentaries, The 180 Rule and Ways Around it](https://comicscommentaries.blogspot.com/2009/12/180-rule-and-ways-around-it.html); [Proko, Cinematic storytelling pitfalls](https://www.proko.com/lesson/cinematic-storytelling-and-compositional-pitfalls)

### Inferences
- `timeOfDay` dovrebbe generare in modo deterministico un frammento di prompt per la luce. Esempi: mattina (luce fredda e morbida), pomeriggio (luce piena), golden hour (luce calda radente, ombre lunghe), sera/blue hour (cielo blu, luci dei lampioni accese), notte (interni illuminati da lampade calde, esterni con luce artificiale). In questo modo la luce resta coerente in tutte le vignette della scena.
- Il meteo va definito per scena, e per giorno quando le scene sono contigue: non può piovere in una vignetta e fare sole in quella dopo, dentro la stessa scena.
- Per ogni scena va tenuto un elenco degli oggetti di scena chiave e del loro stato (telefono in mano o in tasca, occhiali da sole messi o in testa, bicchiere pieno o vuoto, borsa).
- Per i dialoghi a due conviene un campo `screenSide` per personaggio nella scena (sinistra/destra), da riusare nei prompt delle vignette campo/controcampo.

### Gaps
- Non ho trovato fonti specifiche su meteo e continuità nei fumetti. Le regole su meteo e oggetti sono estese per analogia dal cinema.

## 6. Errori di continuità tipici nei fumetti AI e come mitigarli

### Takeaway
Ogni generazione AI è indipendente, quindi senza uno stato esplicito i dettagli derivano tra una vignetta e l'altra: outfit, capelli, accessori. I praticanti usano reference sheet in input come immagini, la vignetta precedente come contesto, prompt a blocchi fissi con vincoli negativi, rigenerazione immediata delle vignette fuori posto e un nuovo ancoraggio periodico. Non esistono benchmark indipendenti per la continuità di outfit e oggetti per vignetta.

### Cited Findings
- La deriva nasce dal contesto e non dal modello: "each image generation is a fresh inference" (ogni generazione d'immagine è un'inferenza nuova). — [DEV, lidevtools](https://dev.to/lidevtools/the-ai-manga-consistency-checklist-5-lessons-from-100-pages-3g64)
- Finestra scorrevole: ogni vignetta riceve la reference sheet più l'output della vignetta immediatamente precedente. — [DEV, lidevtools](https://dev.to/lidevtools/the-ai-manga-consistency-checklist-5-lessons-from-100-pages-3g64)
- Prompt a quattro blocchi: descrizione del personaggio ripetuta parola per parola, descrizione della vignetta, ancora di stile costante, vincoli negativi espliciti contro cambi di outfit, colore dei capelli, età e sfondo. — [DEV, lidevtools](https://dev.to/lidevtools/the-ai-manga-consistency-checklist-5-lessons-from-100-pages-3g64)
- Deriva residua (forma del viso, accessori persi). Consigli: rivedere ogni vignetta e rigenerare subito, generare in ordine, obiettivo circa 90% di coerenza. — [DEV, lidevtools](https://dev.to/lidevtools/the-ai-manga-consistency-checklist-5-lessons-from-100-pages-3g64)
- Un nuovo ancoraggio alla reference sheet ogni circa 10 vignette riduce la deriva sulle sequenze lunghe (aneddotico). — sintesi della ricerca da [DEV, why AI manga characters look different](https://dev.to/lidevtools/why-ai-generated-manga-characters-look-different-in-every-panel-and-how-i-solved-it-2hdd)
- Un benchmark su 13 modelli di immagine per la coerenza dei personaggi osserva che nessuno verifica se il personaggio giusto indossa l'outfit giusto. — [rentierdigital, benchmark](https://rentierdigital.xyz/blog/ai-image-model-character-consistency-benchmark)
- LlamaGen dichiara 37 vignette su 40 superate al primo giro in un fumetto di 10 pagine con 8 personaggi. Il punteggio è interno al vendor e non indipendente. — [LlamaGen, consistent character generator](https://llamagen.ai/en-gb/features/consistent-character-generator)

### Inferences
- Il bug di Comic Studio (costume da bagno e outfit base alternati in vignette consecutive) ha probabilmente due cause: l'outfit viene scelto per vignetta e non per scena, e manca una fonte di stato. La correzione è strutturale: l'outfit lo decide la scena, la vignetta lo eredita.
- Attenzione alla finestra scorrevole: passare la vignetta precedente come riferimento trascina l'outfit vecchio oltre un cambio di scena. Alla prima vignetta di una scena con outfit nuovo bisogna escludere la vignetta precedente e usare la reference image dell'outfit nuovo.
- Il prompt di ogni vignetta va costruito da uno stato esplicito: personaggi presenti con il loro outfitId (descrizione testuale fissa più reference image dell'outfit), luogo, `timeOfDay` → luce, meteo, oggetti di scena e loro stato, lato dell'inquadratura. Vanno aggiunti vincoli negativi del tipo "no swimsuit" se l'outfit della scena non è un costume da bagno.
- Revisione post-generazione: una verifica VLM per vignetta che confronti l'outfit visibile con l'outfitId atteso e la luce con il `timeOfDay`. Le vignette non conformi vanno a `panel_regenerate`.

### Gaps
- Non esistono benchmark indipendenti o studi accademici sulla continuità per vignetta (outfit e oggetti) nei fumetti AI. Le fonti sono blog di praticanti e vendor.

## 7. Schema dati minimo proposto e regole di validazione

### Takeaway
Si traspone il sistema cinematografico in tre pezzi:
- una timeline delle scene (`day`, `timeOfDay`, luogo, meteo);
- un costume plot (outfit per personaggio e per scena);
- vignette che ereditano lo stato dalla scena.

Il "continuity supervisor" valida queste regole prima della generazione e controlla le vignette dopo. Lo schema qui sotto è una proposta di sintesi (inferenza) costruita sulle fonti delle sezioni 1-6.

### Cited Findings
- Colonne del costume plot: Scene, Day (D/N), Scene Information, Long Description. Accessori specificati, costume base per scena. — [Tiana's Costumes](https://tianascostumes.blogspot.com/2019/05/all-about-breakdown-plots-and-costume.html)
- Script day numerati da 1, giorni X per flashback e sogni, scene time per ogni scena. — [Yamdu](https://yamdu.com/en/learn/preproduction/script-days-and-scene-days/)
- Colonne della continuity breakdown: scena, giorno di racconto, luogo, personaggi, oggetti, costume, trucco, durata, note. — [Stage32](https://www.stage32.com/blog/3257) (snippet)
- Il cambio d'outfit va dichiarato alla transizione e poi tenuto stabile. — [LlamaGen](https://llamagen.ai/guides/consistent-comic-strip-characters)

### Inferences
Schema proposto (TypeScript-like):

```ts
type TimeOfDay = "dawn" | "morning" | "midday" | "afternoon" | "golden_hour" | "evening" | "night" | "late_night";

interface Outfit {               // nel wardrobe sheet della Bibbia, per personaggio
  id: string;                    // es. "giulia_swim"
  characterId: string;
  label: string;                 // "costume da bagno a fascia blu"
  description: string;           // testo fisso, ripetuto verbatim nei prompt
  occasion: ("casual"|"dinner"|"beach"|"sleep"|"work"|"sport"|"formal")[];
  weather?: ("warm"|"mild"|"cold"|"rain")[];
  referenceImage?: string;
}

interface Scene {
  id: string;                    // "S07"
  order: number;                 // ordine di lettura
  day: number;                   // giorno di racconto: 1,2,3… (0 o "X1" per flashback)
  dayLabel?: string;             // "D2" / "N2" (derivabile da day+timeOfDay)
  timeOfDay: TimeOfDay;
  clockTime?: string;            // "20:00" opzionale
  location: { name: string; interior: boolean; city?: string };   // "Boccadasse, esterno"
  weather: string;               // "sereno, ventilato"
  pages: number[];               // pagine/vignette coperte
  characters: {
    characterId: string;
    outfitId: string;            // UNICO per scena
    outfitChanges?: { atPanel: string; toOutfitId: string; shownOnPanel: boolean; reason: string }[];
    hairMakeup?: string;         // "capelli bagnati", "rossetto"
    props?: { item: string; state: string }[];   // "telefono: in mano"
    screenSide?: "left" | "right";
  }[];
  transitionIn: {                // come il lettore capisce il salto
    type: "continuous" | "time_skip" | "new_day" | "location_change" | "flashback";
    caption?: string;            // "Il giorno dopo" / "Genova, ore 20"
    visualCues: ("establishing_shot"|"lighting_change"|"outfit_change"|"clock"|"weather"|"prop")[];
  };
  lightingPrompt?: string;       // derivato da timeOfDay+interior+weather
  notes?: string;
}
```

Regole di validazione per l'agente continuity supervisor:
1. **Outfit per scena.** Ogni personaggio presente ha esattamente un `outfitId` per scena. Tutte le vignette della scena lo ereditano. Un cambio è ammesso solo tramite `outfitChanges`, con motivo e indicazione se è mostrato in vignetta. Errore se due vignette consecutive della stessa scena hanno outfit diversi senza un `outfitChange`.
2. **Nuovo giorno, nuovo outfit.** Se `scene.day > prev.day`, ogni personaggio ricorrente deve cambiare outfit, salvo un `notes` che giustifichi la ripetizione. Warning se un personaggio indossa lo stesso outfit in più di un giorno.
3. **Coerenza con l'occasione.** L'`occasion` dell'outfit deve essere compatibile con il luogo e l'attività: il costume da bagno solo con `location` spiaggia, piscina o barca; l'abito da sera per cena o evento; il pigiama in notte e interno. Verifica anche il meteo e la stagione.
4. **Monotonia temporale.** Dentro lo stesso `day`, `timeOfDay` non torna indietro rispetto alla scena precedente, salvo `transitionIn.type = "flashback"`. Se `timeOfDay` va da night a morning, `day` deve crescere.
5. **Segnalare i salti.** `new_day`, salti di più di qualche ora e flashback richiedono una `caption` oppure almeno due `visualCues` forti, ricordando che il cambio d'outfit da solo è debole secondo Hamm. `location_change` richiede caption o establishing shot. Il primo pannello di una scena nuova deve essere un establishing shot o portare la didascalia.
6. **Luce derivata.** `lightingPrompt` si genera da `timeOfDay`, interno/esterno e meteo, ed è iniettato identico in tutte le vignette della scena. Una vignetta non può specificare una luce in conflitto.
7. **Coerenza del dialogo.** Riferimenti temporali nei dialoghi ("domani", "dopodomani", "stasera") creano vincoli. La scena che realizza "domani" deve avere `day = day_corrente + 1`. Il validatore estrae i riferimenti con un LLM e segnala le incoerenze.
8. **Oggetti di scena.** Un oggetto introdotto nella scena mantiene il suo stato finché un'azione non lo cambia. Lo stato finale di una scena si propaga alla successiva quando è `continuous`.
9. **Direzione di sguardo.** Nei dialoghi a due, `screenSide` resta costante dentro la scena salvo uno stacco motivato (warning, non errore, perché nei fumetti la regola è flessibile).
10. **Prompt delle vignette.** Ogni prompt contiene la descrizione verbatim dell'outfit e la sua reference image, il `lightingPrompt` e vincoli negativi derivati. La prima vignetta dopo un cambio d'outfit non usa la vignetta precedente come riferimento visivo.

Flusso del ruolo "continuity supervisor":
- **Dopo la sceneggiatura:** costruisce la timeline delle scene e il costume plot, applica le regole 1-9 e propone le didascalie mancanti.
- **Prima della generazione:** congela lo stato per scena.
- **Dopo la generazione:** verifica con un VLM outfit, luce e oggetti per vignetta e manda a rigenerazione le vignette non conformi.

Applicato all'episodio di Genova:
- servono N giorni espliciti (D1…Dn) e una scena per cena serale (evening o night, interno, luci calde);
- vanno aggiunte didascalie a ogni cambio di giorno ("Il giorno dopo", "Dopodomani, Boccadasse");
- il protagonista maschile ha bisogno di un outfit per giorno;
- il costume da bagno va limitato alla sola scena di spiaggia.

### Gaps
- Lo schema e le regole sono una proposta di sintesi e non sono stati validati su produzioni reali. Le soglie (per esempio "due segnali visivi" o "nuovo outfit per ogni giorno") sono euristiche ricavate dalla pratica cinematografica e da Hamm, non standard documentati per il fumetto.
