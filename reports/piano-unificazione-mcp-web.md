# Piano: un solo studio per MCP e web

Stato: proposta del 2 novembre 2026. Fasi 0, 1 e 2 fatte lo stesso giorno; fase 3 e importazione della fase 4 fatte il 20 novembre 2026 (vedi le sezioni «Esito»). Restano il LaunchAgent dello studio, le fasi 5 e 6.

## Obiettivo

- Claude Desktop (per esempio con Opus 5.5) lavora sugli **stessi progetti** della web app, con **gli stessi tool** dell'agent integrato.
- Chi lavora su una parte del progetto la **blocca** finché non ha finito. Gli altri la vedono in sola lettura; l'umano può sempre riprendersela con un tasto.
- **Un solo archivio**, una sola coda di generazione, un solo registro spese.

## Da dove si parte (fatti verificati nel codice)

| | Server MCP | Web app |
|---|---|---|
| Tool | 37, in `src/tools/` | circa 70, in `web/server/agent/tools.ts` e `bibleTools.ts` |
| Dati | `data/`: 6 storie, 3,3 GB | `web/data/`: 15 storie (bibbie comprese), 4 progetti, 114 chat, libreria, cestino, 1,8 GB |
| Processo | LaunchAgent `com.comicstudio.server`: `mcp-use start --port 3737 --tunnel`, bundle in `.mcp-use/build` | `npm run dev` (tsx watch) su 3838 e 5180 |
| Progetti | non li conosce | sì, con la Bibbia del progetto |

- I tool hanno gli stessi nomi nei due lati ma sono scritti due volte. All'MCP mancano progetti, Bibbia, guardaroba, copertine, libreria, stile narrativo e cestino.
- Il blocco che serializza le scritture di una storia vive in memoria (`src/store.ts:3`). Due processi sulla stessa cartella si sovrascriverebbero la Bibbia della storia.
- Entrambi i processi, all'avvio, riprendono i lavori in coda (`resumePending`). Sulla stessa cartella la stessa immagine verrebbe generata e pagata due volte.
- Storie presenti in tutti e due gli archivi, con la copia web più recente:

  | Storia | MCP | Web |
  |---|---|---|
  | `imboscata-nel-passo_0b6ff7` | 31/10 | 1/11 |
  | `la-luce-di-lia_565d19` | 30/10 | 31/10 |
  | `polvere-e-oceano_438993` | 30/10 | 1/11 |

- Storie solo nell'MCP: «Il coraggio di Luca» (`il-coraggio-di-luca_a871a4`, finita, 282 vignette) e due «Nuova storia» vuote (`nuova-storia_060fc6`, `nuova-storia_4110aa`: fase pitching, 0 vignette).
- mcp-use espone `server.app` (Hono) e `server.fetch`, ma il tunnel pubblico esiste solo nel suo CLI (`mcp-use start --tunnel`). Nei tipi di questa versione non ho trovato la notifica `tools/list_changed` lato server.
- zod 4.6.7 ha `z.fromJSONSchema`: uno schema JSON ricevuto via HTTP si può riconvertire in zod.

## Architettura

```
Claude Desktop / claude.ai ──MCP──▶ Porta MCP (mcp-use, 3737, tunnel, widget)
                                        │ HTTP locale + token
Browser ───────────────────────────────▼
                                    Studio (server web, 3838)
                                    unico proprietario di dati, coda, lock, spese, eventi
```

- **Lo studio è il server web.** È l'unico processo che legge e scrive i dati, gestisce la coda, i lock, il registro spese e gli eventi per il browser.
- **Il server MCP diventa una porta d'ingresso sottile.** All'avvio chiede allo studio l'elenco dei tool (nome, descrizione, schema JSON, annotazioni) e li registra. A ogni chiamata inoltra argomenti e `workId` allo studio. Non importa più il core dei dati e non riprende la coda.
- I widget (soggetti, cast, storyboard, lettore) restano nel server MCP, ma leggono i dati dallo studio.

Perché non un solo processo con l'MCP dentro il server web:
- il tunnel e la compilazione dei widget esistono solo nel CLI di mcp-use;
- così lo studio mantiene il ricaricamento automatico in sviluppo;
- un tool nuovo scritto nella web app arriva a Claude senza riscriverlo.

Il costo è che servono due processi accesi, e lo studio deve esserlo sempre (vedi le decisioni in fondo).

**Garanzia di un solo proprietario.** Lo studio prende un file di lock nella cartella dati (`.owner.lock` con il pid). Un secondo processo sulla stessa cartella rifiuta di partire. È il punto che impedisce le doppie generazioni.

## Sessioni di lavoro e lock

### Chi lavora
- **Agent esterno**: una chat di Claude Desktop, di claude.ai o di Claude Code, identificata da una sessione di lavoro (`workId`).
- **Agent integrato**: una chat della web app, durante una sua risposta.
- **Umano**: le modifiche fatte a mano nella web app.

### Ambiti (coincidono con le sezioni della web app)

| Livello | Ambiti |
|---|---|
| Progetto | `project` (tutto), `project:info` (nome, idea, copertina), `bible:characters`, `bible:locations`, `bible:props`, `bible:style`, `bible:narrative` |
| Storia | `story` (tutta), `characters`, `locations`, `props` (oggetti: la pagina è in lavorazione in un'altra sessione), `style`, `narrative`, `plot` (soggetti, trattamento, scene, sceneggiatura), `storyboard` (vignette, impaginazione, bozze), `production` (produzione, rigenerazioni, tavole intere, QA), `reader` (render, copertina, export) |

Regole di conflitto:
- `project` blocca tutto il progetto; `story` blocca tutta la storia; un ambito di sezione blocca solo quella sezione.
- **Bibbia condivisa**: in una storia collegata alla Bibbia del progetto, personaggi, ambienti e stili salgono alla Bibbia e scendono in tutte le storie collegate. In quel caso il lock si prende sull'ambito `bible:*` del progetto, non sulla sola storia.
- La lettura è sempre libera: la web app mostra in diretta cosa sta facendo Claude.
- Le generazioni già in coda continuano. Annullare o rigenerare sono scritture (ambito `production`).

### Ciclo di una sessione esterna
1. **Apertura**: `work_start({ projectId, storyId?, scopes, intent })` restituisce `workId` e scadenza. Se l'ambito è occupato, risponde con chi lo occupa e da quanto. Richiamarla con lo stesso `workId` allarga la sessione ad altri ambiti.
2. **Lavoro**: dall'MCP ogni tool che scrive richiede `workId`; quelli che leggono no. Una scrittura fuori dagli ambiti dichiarati viene rifiutata con un messaggio che dice come allargare la sessione. Ogni chiamata rinnova la scadenza.
3. **Chiusura**: `work_done({ workId, summary })` libera tutto. Il riassunto compare nella web app come notifica e resta nel diario della storia.
4. **Scadenza**: dopo 15 minuti senza chiamate la sessione scade da sola (una chat abbandonata non blocca il progetto per sempre).
5. **Revoca**: il tasto «Togli a Claude» nella web app chiude la sessione. La chiamata successiva di Claude riceve «sessione revocata dall'utente» e Claude lo dice in chat. Ogni tool salva in un colpo solo, quindi una revoca tra due chiamate non lascia dati a metà.
6. Con `work_status` si vede chi sta lavorando su cosa.

La sessione di lavoro è nostra, non quella del protocollo MCP: Claude Desktop usa una sola connessione per tutte le chat, quindi la chiusura della connessione non dice niente.

### Agent integrato e umano
- **Agent integrato**: all'inizio di ogni risposta prende in automatico gli ambiti dei tool che usa e li rilascia alla fine. Se un ambito è occupato, lo dice all'utente («Claude Desktop sta modificando i Personaggi»).
- **Umano**: un middleware sulle route REST che scrivono traduce il percorso in ambito e risponde `423 Locked` se è occupato.
- **Interfaccia**:
  - banner nella sezione occupata («Claude Desktop sta modificando: Personaggi · da 3 min · [Togli a Claude]»);
  - pulsanti di modifica disattivati in quella sezione;
  - notifica con il riassunto quando la sessione si chiude.

### Dove vive
- Modulo unico nello studio (per esempio `web/server/work.ts`), con un controllo `assertCanWrite(holder, scopes)` chiamato da tre punti: chi esegue i tool, il middleware REST e l'agent integrato.
- Sessioni salvate in `<dataDir>/work-sessions.json`, così un riavvio dello studio non le perde.
- Eventi verso il browser con un nuovo tipo `work` nel bus esistente (`web/server/bus.ts`).

## Un solo strato di tool

Ogni `ToolDef` (`web/server/agent/tools.ts:140`) riceve due campi:
- `writes(args)`: gli ambiti che scrive (assente vuol dire sola lettura). Per esempio `cast_upsert` scrive `characters` o `locations` in base agli argomenti.
- `expose`: se il tool va alla web app, all'MCP o a entrambi.

Il contesto che oggi la chat web passa ai tool va sostituito per l'MCP:

| Oggi nella web app | Via MCP |
|---|---|
| `ctx.projectId` (19 usi) | il progetto della sessione di lavoro; i tool di lettura accettano `projectId` esplicito |
| `ctx.confirm` (`project_trash`, `story_trash`) | parametro `confirmed: true`, da passare dopo aver chiesto in chat |
| `ctx.attachment` (`reference_add`, `cover_set_image`, `location_view_upsert`, `cover_generate`) | `uploadId` di un'immagine caricata dalla web app |
| `delegate`, `gate` | non esposti: Claude usa i suoi sub-agent e i widget |

Da portare nello studio, perché oggi esistono solo nell'MCP:
- `role_brief`;
- i tool dei widget: `show_pitches`, `show_cast`, `show_storyboard`, `show_reader`, `ui_snapshot`, `ui_image`, `studio_status`.

Altri interventi:
- **Descrizioni**: togliere i riferimenti alla pagina aperta e al blocco `<contesto>`.
- **Numero di tool**: circa 75 descrizioni pesano nel contesto di Claude Desktop. Se serve, un profilo MCP nasconde quelli di amministrazione (libreria, cestino).
- **Endpoint dello studio**: `GET /api/agent/tools` (catalogo) e `POST /api/agent/tools/:name` (chiamata). Ascoltano solo su 127.0.0.1 e chiedono un token condiviso con la porta MCP, così una pagina web qualsiasi non può chiamarli.
- **Alla fine** `src/tools/` va in pensione; il core in `src/` resta condiviso.

## Fasi

**Fase 0: verifiche e decisioni** (piccola)
- Prototipo della porta MCP con 2-3 tool presi dal catalogo dello studio, riconvertiti con `z.fromJSONSchema`. Va controllato che Claude Desktop li veda e che un widget si apra ancora.
- Lock del proprietario unico sulla cartella dati.
- Decisioni elencate in fondo.

**Fase 1: strato di tool unico nello studio** (media)
- Campi `writes` ed `expose`, contesto per l'MCP, endpoint catalogo e chiamata con token.
- `role_brief` e gli endpoint dei widget.
- Test con il provider finto di pi-ai, come gli attuali `web/test`.

**Fase 2: sessioni di lavoro e lock** (grande)
- Modulo sessioni con ambiti, conflitti e Bibbia condivisa, scadenza, revoca e persistenza.
- Controllo nei tool, nel middleware REST e nell'agent integrato.
- Interfaccia: banner, sezioni in sola lettura, «Togli a Claude», notifica di fine.
- Test: conflitti, Bibbia condivisa, scadenza, revoca, riavvio.

**Fase 3: porta MCP sottile** (media)
- `index.ts` riscritto come porta: catalogo all'avvio, registrazione, inoltro, `work_start`, `work_done`, `work_status`, widget che leggono dallo studio.
- Errore chiaro «studio spento» se lo studio non risponde. Niente import del core dei dati, niente ripresa della coda.
- Build e riavvio del LaunchAgent (chiedendo prima), poi verifica con una vera chiamata JSON-RPC `tools/list`.
- Un tool nuovo o uno schema cambiato richiedono il riavvio della porta, perché il catalogo si legge all'avvio.

**Fase 4: dati** (piccola, ma da fare con attenzione)
- Backup di `web/data` prima di tutto.
- Importare «Il coraggio di Luca» con l'importer esistente (`src/services/importer.ts`).
- Per le 3 storie doppie tenere la copia web.
- `data/stories` resta com'è, come archivio, senza cancellare niente. Una pulizia eventuale si fa dopo, con inventario e la tua approvazione.
- Un solo registro spese, quello di `web/data` (quello dell'MCP è vuoto; il vecchio è archiviato in `data/ledger.archive-2026-10-31.json`).
- `data/remote.json` (segreto del tunnel) resta alla porta MCP.

**Fase 5: skill e istruzioni** (piccola)
- `skills/comic-director` e le istruzioni dei ruoli: apri la sessione sull'ambito più piccolo che serve, chiudila con un riassunto, cosa fare se un ambito è occupato o la sessione è revocata.
- Istruzioni del server MCP aggiornate.
- La skill `comic-director` installata in Claude va aggiornata a parte: non arriva dal repository.

**Fase 6: verifica completa**
- Scenario end-to-end:
  1. Claude Desktop apre una sessione sui Personaggi.
  2. La web app mostra il banner e blocca le modifiche (anche via REST con `423`).
  3. L'agent integrato si ferma su quella sezione.
  4. Revoca: la chiamata successiva di Claude riceve l'errore.
  5. Nuova sessione e `work_done`: arriva la notifica.
- Robustezza: riavvio dello studio a sessione aperta (la sessione sopravvive) e scadenza dopo 15 minuti.
- Obiettivo di partenza: Claude Desktop con Opus 5.5 scrive la sceneggiatura di un progetto della web app e la si vede comparire in diretta.

**Fase 7: dopo, facoltativa**
- Modello per ruolo nelle Impostazioni della web app (oggi i sub-agent usano il modello della chat: `web/server/agent/session.ts:334`).
- Claude Code in background avviato dalla web app («Fai scrivere a Claude»): usa il login dell'abbonamento e si collega alla stessa porta MCP.

## Esito della fase 0

Fatto e verificato il 2 novembre 2026, senza toccare il server MCP in uso (porta 3737) né i dati veri: le prove di scrittura sono state fatte su uno studio di prova con cartella dati vuota e motore immagini finto.

**Proprietario unico della cartella dati.**
- `src/owner.ts` (`claimDataDir`), chiamato all'avvio dallo studio web (`web/server/index.ts`) e dal server MCP (`src/studio.ts`). Sul server MCP vale dalla prossima build.
- Verificato:
  - i riavvii di `tsx watch` riprendono il lock;
  - un secondo studio sulla stessa cartella rifiuta di partire, con un messaggio che dice chi la usa;
  - un lock lasciato da un processo morto, o da un pid riusato dopo un riavvio, scade da solo.

**Tool della chat esposti dallo studio.**
- `web/server/routes/agent.ts`: `GET /api/agent/tools` (catalogo) e `POST /api/agent/tools/:name` (chiamata).
- Token in `<dataDir>/agent-token` (permessi 0600), creato all'avvio dello studio; senza token l'endpoint risponde 401.
- Il catalogo contiene i 72 tool della chat (senza `delegate` e `gate`) più `role_brief`, `ui_snapshot` e `ui_image`.

**Porta MCP prototipo.**
- `gateway.ts`, entry separata da `index.ts`: si avvia con `npx mcp-use dev --entry gateway.ts --port 3739`.
- Verificato con un client MCP vero:
  - `tools/list` dà 79 tool, cioè i 75 del catalogo più i 4 widget;
  - tutti gli schemi si riconvertono con `z.fromJSONSchema`;
  - creazione di progetto e storia, `cast_upsert` e `story_get` arrivano allo studio, e lo studio pubblica gli eventi per il browser;
  - gli argomenti sbagliati vengono fermati dalla porta; gli errori dello studio arrivano leggibili.

**Widget.**
- La porta compilata serve i 4 widget.
- Nello strumento di foto di mcp-use il widget del cast si apre, ma si ferma su «Tool "ui_snapshot" is not available to this app». Il server MCP di oggi si comporta allo stesso modo, quindi è un limite dello strumento e non della porta.
- In modalità sviluppo (`mcp-use dev`) i widget non diventano pronti nello strumento, con nessuno dei due server: le prove dei widget vanno fatte sulla versione compilata.
- **Non ancora verificato**: un widget che carica i dati dentro Claude Desktop attraverso la porta. Il browser locale BrowserOS Neo non aveva finestre aperte, quindi anche la prova con l'Inspector di mcp-use non è stata fatta.

**Test.**
- `web/test/agent.test.ts`: 5 test (token, catalogo, scrittura con evento, errori, lock).
- Suite web: 36 test su 36.
- Tipi puliti nella web app e nella radice; `gateway.ts` è stato aggiunto al `tsconfig` della radice.

**Scoperte per le fasi seguenti.**
- Via MCP, `story_trash` e `project_trash` rispondono «L'utente non ha confermato»: serve il parametro `confirmed` (fase 1).
- `mcp-use dev` riscrive `mcp-env.d.ts`, che è nel repository. Con la porta, i tipi dei widget dovranno venire dalla porta (fase 3).
- La porta legge il catalogo solo all'avvio: un tool nuovo richiede di riavviarla.

## Esito della fase 1

Fatto e verificato il 2 novembre 2026. Come nella fase 0, i dati veri e il server MCP in uso non sono stati toccati.

**Una differenza dal piano.** I due campi `writes` ed `expose` non sono dentro i `ToolDef` di `tools.ts`: quel file aveva modifiche in corso di un'altra sessione. Stanno in due moduli accanto:
- `web/server/agent/writes.ts`: per ogni tool, le sezioni che scrive in base agli argomenti, oppure `"read"` se è di sola lettura. Un test fallisce se un tool di `TOOL_DEFS` non è classificato, o se una voce non corrisponde a nessun tool: un tool nuovo non può sfuggire ai lock della fase 2.
- `web/server/agent/external.ts`: l'adattatore per i client esterni (il vecchio contenuto di `routes/agent.ts`, che ora fa solo autenticazione e smistamento).

**Gli adattamenti per i client esterni.**

| Nella chat della web app | Via MCP |
|---|---|
| Progetto aperto (`story_list`, `cover_generate`, `cover_approve`, `cover_view`) | parametro `projectId` aggiunto allo schema; in fase 2 lo darà anche la sessione di lavoro |
| Dialogo di conferma (`story_trash`, `project_trash`) | parametro `confirmed`; senza, il tool non parte e spiega di chiedere all'utente |
| Allegati della chat | `reference_add` e `cover_set_image` restano alla web app; `cover_generate` e `location_view_upsert` perdono il parametro degli allegati |
| `delegate`, `gate` | restano alla web app |

**Annotazioni.** Il catalogo dice quali tool sono di sola lettura (16, più i 4 widget) e quali distruttivi (5: `cast_remove`, `location_view_remove`, `outfit_remove`, `story_trash`, `project_trash`). La porta le passa ai client come `readOnlyHint` e `destructiveHint`. Le istruzioni della porta spiegano progetto, conferma e allegati.

**Descrizioni.** Nessuna aveva bisogno di essere riscritta per l'MCP. L'unica che parlava del blocco `<allegati>` è quella di `reference_add`, che resta alla web app.

**Verifica.**
- Test in `web/test/agent.test.ts`: 8, tutti verdi (classificazione completa, catalogo adattato, progetto come parametro, cestino con conferma, errori, lock).
- Suite web: 39 test su 39. Tipi puliti in web e radice.
- Prova con un client MCP vero attraverso la porta, su uno studio di prova:
  - 77 tool, 20 marcati di sola lettura, 5 distruttivi;
  - nessun tool della sola web app esposto;
  - `story_list` con `projectId` elenca solo quel progetto;
  - il cestino rifiuta senza conferma e agisce con `confirmed: true`.

**Rimandato.** Le immagini che l'utente vuole dare a Claude come riferimento. Ci vorrà un posto nella web app dove caricarle per i client esterni (o un percorso locale, ma va limitato perché il tunnel espone la porta). Per ora si caricano dalle pagine dei personaggi e degli ambienti, e Claude le usa con `upload_use`.

## Esito della fase 2

Fatto e verificato il 2 novembre 2026, sullo studio di prova. Sul tuo studio di sviluppo il codice è attivo, ma senza sessioni aperte non cambia niente. Il server MCP in uso non è stato toccato.

**Dove sta.**
- `web/server/work.ts`: sessioni, ambiti, conflitti, scadenza, revoca, salvataggio in `<dataDir>/work-sessions.json` (le aperte più le ultime 20 chiuse).
- `web/server/routes/work.ts`: elenco e revoca per l'interfaccia, più la guardia sulle modifiche a mano.
- `web/client/components/WorkHost.tsx`: il riquadro nella web app.

**Come funziona.**
- **Ambiti come percorsi**: `p:<progetto>/s:<storia>/characters`, `p:<progetto>/bible/characters`, `p:<progetto>/info` e così via. Due ambiti sono in conflitto se uno contiene l'altro: il progetto intero blocca tutte le sue storie, la storia intera blocca tutte le sue sezioni.
- **Bibbia condivisa**: in una storia collegata (`projectLinks.enabled`), personaggi, ambienti e oggetti prendono anche l'ambito della Bibbia; stile grafico e narrativo solo se la storia li eredita. Due storie collegate non possono quindi modificare i personaggi insieme, mentre la trama sì.
- **Agent esterni**: `work_start`, `work_done`, `work_status`. Ogni tool accetta `workId`, e quelli che scrivono lo richiedono. Una chiamata rinnova la sessione; dopo 15 minuti senza chiamate scade (controllo ogni 30 secondi).
- **Agent della web app**: prende gli ambiti nel `beforeToolCall` di `session.ts`, accanto al controllo del tetto di spesa, e anche per i sub-agent; li lascia a fine risposta. Su un ambito occupato il tool risponde «Bloccato: …» e l'agent lo dice all'utente.
- **Modifiche a mano**: un middleware traduce metodo e percorso REST nelle sezioni toccate e risponde `423` con chi occupa e cosa sta facendo. Le route senza regola valgono come «tutta la storia» o «tutto il progetto», così una route nuova resta protetta.

**Differenze dal piano.**
- **Le sessioni si allargano da sole.** Una scrittura fuori dalle sezioni dichiarate non viene rifiutata: se la sezione è libera la sessione la prende e il risultato lo dice («Sessione … allargata a: …»); se è occupata, viene rifiutata. Così Claude non resta bloccato per una sezione dimenticata, e il riquadro mostra comunque in diretta cosa tiene. Le sezioni in `work_start` sono quindi facoltative: servono a prenotare in anticipo.
- **Anche l'agent della web app blocca le modifiche a mano**, ma solo durante una sua risposta (alla fine lascia tutto).
- **Interfaccia ridotta.** C'è un riquadro in basso a destra, su tutte le pagine, con:
  - chi sta lavorando, su cosa e da quanto;
  - il tasto «Togli a …», con conferma, per gli agent esterni;
  - il riassunto quando un agent esterno chiude la sessione, o l'avviso quando scade.

  I pulsanti delle sezioni occupate non vengono disattivati: la modifica arriva al server, che risponde 423, e il messaggio compare dove la web app mostra già gli errori. Il riquadro è montato con due righe in `Shell.tsx`, un file che ha modifiche non committate di un'altra sessione.
- **La porta riprova per un minuto a leggere il catalogo**, invece di fermarsi se lo studio non è ancora acceso. All'avvio del Mac i due servizi partono insieme.

**Verifica.**
- `web/test/work.test.ts`: 8 test (ambiti annidati, Bibbia condivisa, sessione obbligatoria e allargamento, 423 sulle modifiche a mano, agent della web app bloccato con il provider finto, revoca, scadenza con orologio finto, chiusura con riassunto e salvataggio).
- `web/test/agent.test.ts` aggiornato: le scritture ora passano da una sessione.
- Suite web: 47 test su 47. Tipi puliti in web e radice.
- Con un client MCP vero attraverso la porta:
  - 80 tool;
  - una scrittura senza sessione viene rifiutata;
  - `work_start` sui Personaggi funziona, e una scrittura sulla Trama allarga la sessione da sola;
  - una modifica a mano dei personaggi riceve `423` con il nome dell'agent e il suo intento;
  - dopo `work_done` la modifica a mano passa (200), e l'evento con il riassunto arriva al browser via SSE.

**Non verificato.** Il riquadro visto nel browser: BrowserOS Neo locale non aveva finestre aperte. Il componente compila (tipi e Vite).

## Esito della fase 3

Fatto il 20 novembre 2026, sul servizio vero.

**La porta è in servizio.**
- `index.ts` è la porta (il prototipo `gateway.ts`, rinominato); il LaunchAgent `com.comicstudio.server` la serve dalla build, con lo stesso tunnel: l'URL del connettore non è cambiato.
- Verificato con un client MCP vero, in locale e dal tunnel pubblico: 82 tool, tutti i 37 del vecchio server compresi; `studio_status` legge `web/data` e i progetti della dashboard; una scrittura senza sessione viene rifiutata.
- Il vecchio `src/tools/` non è più caricato; resta nel repository finché non lo si toglie.

**Aggiunte nello studio** (`web/server/agent/external.ts`):
- `studio_status`, che mancava: motori, budget, storie e ora anche i progetti.
- `ui_action` (solo per i widget): i clic nei widget (approva, rigenera, produci, esporta…) valgono come modifiche fatte a mano e non chiedono una sessione. Solo gli 11 tool che i widget usano.
- Nella porta `ui_snapshot`, `ui_image` e `ui_action` sono registrati con i loro tipi, e i `show_*` esportati: i widget prendono i tipi da lì (`mcp-env.d.ts`).
- Il widget del lettore mandava `lettering` a `pages_render`, che nello studio non esiste (il lettering c'è sempre): tolto. Un test controlla che ogni argomento mandato dai widget esista nello schema dello studio.

**Sviluppo separato.** `npm run dev` in `web/` usa 3848/5190 e `web/data-dev`, un clone APFS di `web/data` creato al primo avvio. `web/scripts/studio.mjs` (`npm run studio:install|restart|status|uninstall`) installa lo studio come LaunchAgent `com.comicstudio.studio` (produzione, client compilato, log in `~/Library/Logs/comic-studio-studio.log`).

**Fase 4, in parte.** Backup di `web/data` in `~/Documents/Projects/comic-studio-backups/web-data-2026-11-20` (clone APFS). «Il coraggio di Luca» importato nel progetto nuovo `il-coraggio-di-luca_33d4aa`. Le altre storie dell'MCP erano già importate; le due «Nuova storia» vuote restano in `data/`.

**Verifica.** Suite web 49 su 49 (2 test nuovi: clic dei widget e `studio_status`). Tipi puliti in web e radice.

**Ancora da fare.**
- LaunchAgent dello studio: non installato, perché la porta 3838 era occupata dal `npm run dev` dell'utente. Finché non c'è, la porta MCP funziona solo quando la dashboard è accesa sulla 3838.
- Widget dentro Claude attraverso la porta: compilati e serviti, non ancora provati in una chat.
- Fase 5: la skill `comic-director` installata in Claude non sa delle sessioni di lavoro (la porta risponde spiegando di chiamare `work_start`).

## Decisioni per te

Prese il 2 novembre 2026:
- **Studio**: un LaunchAgent stabile con `npm start` sui dati veri; lo sviluppo si fa su una copia dei dati, con altre porte.
- **Lock**: per sezione.
- **Scadenza**: 15 minuti senza chiamate.
- **Storie solo nell'MCP**: «Il coraggio di Luca» entra in un progetto nuovo. Le due «Nuova storia» vuote restano solo nel vecchio archivio `data/`, senza cancellarle.

Le opzioni che erano state proposte:

1. **Chi tiene acceso lo studio.**
   - Consigliato: un LaunchAgent con `npm start` (stabile), e lo sviluppo su una copia dei dati con altre porte.
   - Alternativa: il tuo `npm run dev`. È più comodo, ma ogni modifica al codice riavvia lo studio mentre Claude lavora, e una chiamata in corso fallisce.
2. **Granularità dei lock.** Consigliato: per sezione. Il lock su un singolo personaggio si può aggiungere dopo.
3. **Scadenza per inattività.** Proposta: 15 minuti.
4. **Le storie solo nell'MCP.** In che progetto va «Il coraggio di Luca»? Le due «Nuova storia» vuote si lasciano fuori?

## Rischi

- **Studio spento o in riavvio**: la porta MCP risponde con un errore chiaro, e Claude lo riferisce invece di insistere.
- **Troppi tool nel contesto di Claude Desktop**: si risolve con il profilo MCP.
- **Claude dimentica `work_done`**: la scadenza libera comunque, e la skill lo ricorda.
- **Skill installata in Claude non aggiornata**: Claude non saprebbe delle sessioni di lavoro. La porta MCP restituisce un errore che spiega di chiamare `work_start`, quindi il flusso si corregge da solo.
- **Sicurezza**: lo studio resta su 127.0.0.1 e l'endpoint dei tool chiede un token. Il tunnel espone solo la porta MCP, con il percorso segreto di oggi.
