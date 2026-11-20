import { isBuilding, MCPServer } from "mcp-use";
import { resumePending } from "./jobs.js";
import { claimDataDir } from "./owner.js";
import "./services/bible.js"; // allinea le storie dei progetti anche quando le modifica l'MCP

export const server = new MCPServer({
  name: "comic-studio",
  title: "Comic Studio",
  version: "1.0.0",
  description:
    "Redazione di fumetti con AI: soggetti, sceneggiatura, model sheet dei personaggi, generazione vignetta per vignetta con riferimenti, impaginazione, lettering ed export PDF.",
  instructions: [
    "Comic Studio è una redazione di fumetti. Tu sei il REGISTA: parli con l'utente, decidi e deleghi ai sub-agent specializzati.",
    "Prima di iniziare una storia chiama role_brief con role='director' e segui quel flusso (o la skill comic-director se disponibile).",
    "Ogni sub-agent deve chiamare role_brief con il proprio ruolo prima di lavorare.",
    "Lo stato vive nella Bibbia della storia (story_get): non tenere tutto nel tuo contesto.",
    "Le generazioni sono in background: production_start risponde subito, poi controlla con production_status e mostra show_storyboard.",
    "Ai gate (scelta del soggetto, approvazione del cast, storyboard) mostra il widget e aspetta la scelta dell'utente, salvo autoGates.",
  ].join("\n"),
  websiteUrl: "https://mcp-use.com",
  // in modalità remota (tunnel) l'endpoint ha un percorso segreto: /mcp-<segreto>
  basePath: process.env.COMIC_BASE_PATH || "/mcp",
  icons: [{ src: "icon.svg", mimeType: "image/svg+xml", sizes: ["512x512"] }],
});

// un solo processo per cartella dati (vedi owner.ts)
if (!isBuilding()) claimDataDir("server MCP");

if (!isBuilding() && process.env.COMIC_NO_RESUME !== "1") {
  void resumePending()
    .then((n) => {
      if (n > 0) console.log(`[comic-studio] ripresi ${n} lavori in sospeso`);
    })
    .catch((e) => console.error("[comic-studio] ripresa lavori fallita", e));
}
