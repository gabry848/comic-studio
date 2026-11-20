# Comic Studio

Una redazione di fumetti con AI dentro Claude. Claude fa il **regista**: parla con te e delega a sub-agent specializzati (soggettisti, critico, sceneggiatore, impaginatore, character designer, controllo qualità). Lo **studio** (il server della web app in `web/`) tiene la "Bibbia" di ogni storia, mette in coda le generazioni d'immagine, impagina, fa il lettering ed esporta in PDF/CBZ. Questo server MCP è la **porta** che collega Claude allo studio, e quattro **widget** (MCP Apps) ti mostrano tutto in chat mentre procede.

```
richiesta → 3 soggettisti → critico → [scegli tu] → sceneggiatura + impaginazione
→ model sheet personaggi e luoghi → [approvi tu] → thumbnail → [approvi tu]
→ produzione vignetta per vignetta (con riferimenti) → QA automatico → lettering → PDF
```

## Requisiti

- Node.js **22.22 o più recente** (`node -v`)
- Una chiave OpenAI con accesso a GPT Image 2.5 (per il motore `openai`). In alternativa ComfyUI o Draw Things in locale, oppure il motore `mock` per provare gratis.
- Claude Desktop

## Installazione (una volta)

```bash
cd ~/Documents/AiAgents/work_dir/comic-studio
npm install
npm run build
npm test                         # test unitari, gratuiti
npm run setup:claude             # mostra la configurazione per Claude Desktop
npm run setup:claude -- --apply  # la scrive (con backup del file originale)
```

Poi **chiudi e riapri Claude Desktop**: troverai `comic-studio` tra i connettori. La chiave OpenAI viene letta da `.env` nel progetto **o nella cartella superiore** (il tuo `work_dir/.env` va già bene). Le altre opzioni sono in `.env.example`.

### Lo studio e la porta MCP

Dati, coda e strumenti stanno in un solo posto: lo **studio**, cioè il server della web app (porta 3838, dati in `web/data`). Il server MCP è una porta sottile: all'avvio legge il catalogo dei tool dallo studio e gli inoltra ogni chiamata. Claude e la dashboard lavorano quindi sugli stessi progetti con gli stessi tool; la porta tiene solo i widget.

```bash
cd web
npm run studio:install   # studio sempre acceso (LaunchAgent), dashboard su http://127.0.0.1:3838
npm run studio:restart   # dopo modifiche al codice dello studio
npm run studio:status
```

- Lo studio va acceso prima della porta. Se è spento, Claude riceve un errore che lo dice.
- La porta legge il catalogo all'avvio: un tool nuovo o uno schema cambiato nello studio richiedono il suo riavvio (`launchctl kickstart -k gui/$(id -u)/com.comicstudio.server`). Se cambiano `index.ts` o i widget, prima `npm run build`.
- Le chiavi API si mettono nella dashboard (Impostazioni → Provider) o nel `.env`, e valgono per tutti e due.
- Da Claude, chi modifica apre una sessione di lavoro (`work_start` … `work_done`): le sezioni prese restano in sola lettura nella dashboard finché non ha finito, e dalla dashboard la puoi togliere.
- `npm run dev` in `web/` gira su 3848/5190 con una copia dei dati in `web/data-dev`, così lo sviluppo non disturba lo studio. Per ripartire dai dati veri cancella `web/data-dev`.
- Il vecchio archivio `data/stories` resta com'è; le storie che erano solo lì si importano dalla dashboard.

### Come si collega

Claude Desktop lancia `scripts/claude-bridge.mjs`. Lo script:
1. avvia il server in background su `http://127.0.0.1:3737/mcp` se non è già acceso;
2. collega Claude al server con `mcp-remote`.

Il server **resta acceso anche chiudendo Claude**, così una produzione lunga continua. Comandi utili:

```bash
npm run server:status   # è acceso?
npm run server:stop     # spegnilo
npm start               # avvialo in primo piano con l'Inspector: http://127.0.0.1:3737/mcp/inspector
```

Log del server: `data/server.log`.

### Connettore remoto: i widget in tutte le chat

Le chat con una cartella del computer allegata usano i server locali tramite un ponte che **non mostra i widget**. Per vederli ovunque, Comic Studio si collega come **connettore personalizzato** di Claude, tramite un tunnel HTTPS verso il server sul tuo Mac:

```bash
npm run build
npm run remote:on        # accende il tunnel e stampa l'URL del connettore
```

Poi in Claude: **Impostazioni → Connettori → Aggiungi connettore personalizzato**. Nome: *Comic Studio*; URL: quello stampato; nessuna autenticazione. Nelle chat attiva "Comic Studio" e spegni il vecchio "comic-studio" locale, altrimenti i tool sono doppi. Per toglierlo del tutto: `npm run setup:claude -- --remove`. Alla prima apertura di un widget Claude chiede il permesso: scegli *Consenti sempre*.

- L'URL è stabile tra un riavvio e l'altro e contiene un **segreto**: chi lo conosce usa il tuo studio e il tuo budget, quindi non condividerlo. Per cambiarlo cancella `data/remote.json` e rilancia `remote:on`. Senza il segreto il server risponde 404.
- Il traffico passa dal relay di mcp-use (`*.tunnel.mcp-use.run`).
- Il connettore funziona **solo se il server è acceso sul Mac**. Per farlo partire a ogni login: `npm run remote:autostart` (per spegnerlo: `npm run remote:autostart -- off`).
- Altri comandi: `npm run remote:url` (ristampa l'URL), `npm run remote:status`, `npm run remote:off` (torna solo locale).

## Come si usa

In Claude scrivi per esempio: *"Usa Comic Studio: fammi un fumetto di 4 tavole su un faro che si riaccende, stile ligne claire"* oppure *"una storia a caso, sorprendimi"*.

Il regista segue la skill `comic-director` (arriva dal server tramite `role_brief`; puoi anche salvarla tra le tue skill). Si ferma a tre **gate** per farti scegliere:

| Gate | Widget | Cosa fai |
|---|---|---|
| Soggetti | `pitch-board` | scegli, unisci due pitch o ne chiedi altri |
| Cast | `cast-board` | approvi una model sheet per personaggio e luogo |
| Storyboard e produzione | `storyboard` | controlli le bozze, segui la generazione dal vivo, rigeneri o approvi una vignetta |
| Lettura | `reader` | sfogli il fumetto ed esporti in PDF o CBZ |

Se dici "fai tu" (`autoGates`), il regista decide da solo.

## Modelli e costi (misurati nei test)

| Cosa | Modello | Costo misurato |
|---|---|---|
| Model sheet personaggio (2 proposte) | gpt-image-2.5-flare, medium | ~0,02 $ l'una |
| Luogo | flare, medium | ~0,015 $ |
| Thumbnail (bozza senza riferimenti) | flare, low | ~0,005 $ |
| Vignetta finale con 2-3 riferimenti | flare, medium | ~0,02-0,03 $ |
| Tavola intera con 3-4 vignette | gpt-image-2.5-sunburst, high | ~0,07 $ |

Una storia di 2 tavole (7 vignette) completa di cast, thumbnail, produzione e una correzione QA è costata **0,29 $**. Il limite di sicurezza `COMIC_BUDGET_USD` (default 21 $) blocca le chiamate prima di superarlo; il registro delle spese è in `data/ledger.json` e lo vedi con il tool `budget_status`.

### Nuvolette e testi

Di default **il modello d'immagine disegna nuvolette, pensieri, didascalie ed effetti sonori dentro ogni vignetta**, insieme all'arte. Sono più belli, sono composti negli spazi vuoti e non coprono i personaggi, e il costo resta lo stesso. Il QA controlla che il testo sia identico alla sceneggiatura.

Il prezzo è che cambiare una battuta dopo la produzione richiede di rigenerare la vignetta (~0,03 $). Se preferisci testi modificabili gratis, usa la modalità `code`: le nuvolette vengono aggiunte via codice al momento dell'impaginazione. Puoi impostarla:
- per tutto lo studio: `COMIC_LETTERING=code` in `.env`;
- per una storia: preferenza `lettering: "code"`;
- per una singola produzione o rigenerazione: parametro `lettering`.

### Vignette singole o tavola intera?

- **Vignette singole con Flare** (`production_start`): massimo controllo. Ogni vignetta ha il suo prompt, i riferimenti e il QA, e la rigeneri da sola.
- **Tavola intera con Sunburst** (`page_sheet_generate`): il modello disegna tutte le vignette insieme, con più coerenza tra loro ed effetti che attraversano i bordi. Può anche scrivere le nuvolette (`lettering: "model"`, italiano corretto nei test). Costa simile, ma non rigeneri una vignetta sola. È ideale per tavole speciali.

## Motori immagine

| Motore | Quando | Riferimenti (coerenza personaggi) |
|---|---|---|
| `openai` | default, qualità alta, coerenza ottima | sì, fino a 16 immagini |
| `comfyui` | gratis in locale (Z-Image Turbo già configurato) | solo con un workflow di edit in `COMFYUI_EDIT_WORKFLOW` |
| `drawthings` | gratis in locale (RayFlux v3) | no |
| `mock` | prove gratuite di tutto il flusso | finti |

Ogni tool di generazione accetta `engine` per cambiare motore al volo. Per esempio: model sheet con `drawthings`, vignette con `openai`.

**ComfyUI**: i workflow sono file JSON in formato API dentro `comfy-workflows/`, con i segnaposto `{{prompt}}`, `{{width}}`, `{{height}}`, `{{seed}}` e `{{ref1}}`… per le immagini di riferimento. Per aggiungerne uno: in ComfyUI usa *Esporta (API)*, sostituisci i valori con i segnaposto e indica il file in `.env`.

**Draw Things**: attiva *Impostazioni → API Server → HTTP* (porta 7860).

## Struttura

```
index.ts                 punto d'ingresso del server (esporta i tool)
src/studio.ts            server mcp-use e istruzioni per il modello
src/tools/*.ts           tool: storia, design, produzione, finitura, widget
src/schemas.ts           schema della Bibbia
src/jobs.ts              coda di generazione in background (riprende dopo un riavvio)
src/prompts.ts           "pacchetti vignetta": prompt + riferimenti
src/layout.ts            21 template di tavola e formati di generazione
src/lettering.ts         nuvolette, didascalie, SFX disegnati come tracciati vettoriali
src/render.ts, export.ts composizione tavole, PDF con copertina, CBZ
src/engines/*            openai, comfyui, drawthings, mock
src/budget.ts            stima costi, limite di spesa, registro
views/*                  i 4 widget React (MCP Apps)
skills/*                 skill del regista e dei 6 ruoli (servite anche via MCP)
assets/fonts             Comic Neue e Bangers (licenza OFL)
scripts/                 avvio, ponte per Claude Desktop, setup, CLI di debug
test/                    unitari, end-to-end via MCP, prova OpenAI
```

I dati finiscono in `data/stories/<storyId>/`: `bible.json`, model sheet, vignette (tutte le versioni), tavole composte, export.

## Test

```bash
npm test                                   # unitari (gratis)
IMAGE_ENGINE=mock npm start                # in un altro terminale
MCP_URL=http://127.0.0.1:3737/mcp npm run test:e2e   # flusso completo via MCP con il motore finto (gratis)
npm run test:openai                        # 2 chiamate reali a OpenAI (~0,03 $)
npm run call -- studio_status '{}'         # chiama un tool da terminale
```
