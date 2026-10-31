#!/usr/bin/env node
/**
 * Modalità remota: rende Comic Studio raggiungibile da Claude come CONNETTORE
 * PERSONALIZZATO (così i widget MCP Apps funzionano in ogni tipo di chat).
 *
 *   npm run remote:on         → accende tunnel HTTPS + percorso segreto, stampa l'URL
 *   npm run remote:url        → ristampa l'URL del connettore
 *   npm run remote:off        → torna solo locale
 *   npm run remote:autostart  → (macOS) avvio automatico al login con LaunchAgent
 *   npm run remote:autostart -- off
 *
 * L'URL contiene un segreto: chi lo conosce può usare lo studio (e il budget).
 * Non condividerlo. Per cambiarlo: cancella data/remote.json e rilancia remote:on.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  buildExists,
  isUp,
  loadEnv,
  mcpUrl,
  port,
  publicUrl,
  remoteConfig,
  ROOT,
  setRemote,
  startBackground,
  stopBackground,
} from "./lib.mjs";

loadEnv();
const cmd = process.argv[2] ?? "status";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PLIST = path.join(os.homedir(), "Library", "LaunchAgents", "com.comicstudio.server.plist");

async function restart() {
  // se c'è l'avvio automatico (LaunchAgent) riavviamo quello, invece di lanciare un secondo server
  if (process.platform === "darwin" && existsSync(PLIST)) {
    const domain = `gui/${process.getuid?.() ?? ""}`;
    try {
      execFileSync("launchctl", ["kickstart", "-k", `${domain}/com.comicstudio.server`], { stdio: "ignore" });
    } catch {
      // LaunchAgent non caricato (es. dopo un bootout): lo carichiamo al posto del server in background
      stopBackground();
      for (let i = 0; i < 20 && (await isUpAnyPath()); i++) await sleep(300);
      execFileSync("launchctl", ["bootstrap", domain, PLIST]);
    }
    for (let i = 0; i < 60; i++) {
      await sleep(500);
      if (await isUp()) return true;
    }
    return false;
  }
  stopBackground();
  for (let i = 0; i < 20 && (await isUpAnyPath()); i++) await sleep(300);
  return startBackground();
}

async function isUpAnyPath() {
  try {
    const res = await fetch(`http://127.0.0.1:${port()}/`, { method: "HEAD", signal: AbortSignal.timeout(1000) });
    return res.status > 0;
  } catch {
    return false;
  }
}

/** Verifica dall'esterno che l'endpoint pubblico risponda come server MCP. */
async function checkPublic(url) {
  for (let i = 0; i < 20; i++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "comic-remote-check", version: "1" } },
        }),
        signal: AbortSignal.timeout(8000),
      });
      const text = await res.text();
      if (res.ok && text.includes("comic-studio")) return true;
    } catch {
      /* il tunnel si sta ancora collegando */
    }
    await sleep(1500);
  }
  return false;
}

function printConnector(url) {
  console.log(`
==================== CONNETTORE COMIC STUDIO ====================
URL:  ${url}

1. Apri claude.ai (o l'app) → Impostazioni → Connettori
   → "Aggiungi connettore personalizzato".
2. Nome: Comic Studio — URL: quello sopra. Nessuna autenticazione (OAuth vuoto).
3. Nelle chat attiva il connettore "Comic Studio" e, se c'è ancora,
   disattiva quello locale "comic-studio" (altrimenti i tool sono doppi).
4. Alla prima apertura di un widget Claude chiede il permesso: "Consenti sempre".

L'URL è segreto: chi lo conosce può usare lo studio e il tuo budget.
=================================================================`);
}

function autostart(on) {
  if (process.platform !== "darwin") {
    console.log("L'avvio automatico è disponibile solo su macOS.");
    return;
  }
  const uid = String(process.getuid?.() ?? "");
  try {
    execFileSync("launchctl", ["bootout", `gui/${uid}`, PLIST], { stdio: "ignore" });
  } catch {
    /* non era caricato */
  }
  if (!on) {
    if (existsSync(PLIST)) rmSync(PLIST);
    console.log("Avvio automatico disattivato.");
    return;
  }
  stopBackground();
  mkdirSync(path.dirname(PLIST), { recursive: true });
  // log del solo demone fuori da ~/Documents: se launchd non può aprirlo non avvia il servizio.
  // Il server scrive comunque in data/server.log (lo apre runDaemon).
  const log = path.join(os.homedir(), "Library", "Logs", "comic-studio-launchd.log");
  mkdirSync(path.dirname(log), { recursive: true });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.comicstudio.server</string>
  <key>ProgramArguments</key>
  <array>
    <string>${process.execPath}</string>
    <string>${path.join(ROOT, "scripts", "server.mjs")}</string>
    <string>daemon</string>
  </array>
  <key>WorkingDirectory</key><string>${ROOT}</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>${log}</string>
  <key>StandardErrorPath</key><string>${log}</string>
</dict>
</plist>
`;
  writeFileSync(PLIST, xml);
  execFileSync("launchctl", ["bootstrap", `gui/${uid}`, PLIST]);
  console.log(`Avvio automatico attivo (${PLIST}). Il server parte a ogni login e si riavvia se si chiude.`);
}

if (cmd === "on") {
  if (!buildExists()) {
    console.log('Manca la build: esegui prima "npm run build".');
    process.exit(1);
  }
  setRemote(true);
  console.log("Avvio il server con il tunnel HTTPS…");
  if (!(await restart())) {
    console.log("Il server non si è avviato: guarda data/server.log");
    process.exit(1);
  }
  let url;
  for (let i = 0; i < 40 && !url; i++) {
    await sleep(500);
    url = publicUrl();
  }
  if (!url) {
    console.log("Tunnel non disponibile: guarda data/server.log");
    process.exit(1);
  }
  console.log(`Verifico l'URL pubblico… ${(await checkPublic(url)) ? "OK" : "non risponde ancora (riprova tra poco con npm run remote:url)"}`);
  printConnector(url);
} else if (cmd === "off") {
  setRemote(false);
  await restart();
  console.log(`Modalità remota spenta. Server solo locale su ${mcpUrl()}. Puoi rimuovere il connettore personalizzato da Claude.`);
} else if (cmd === "url") {
  const url = publicUrl();
  if (!remoteConfig().enabled || !url) console.log('Modalità remota spenta: usa "npm run remote:on".');
  else printConnector(url);
} else if (cmd === "autostart") {
  autostart(process.argv[3] !== "off");
} else if (cmd === "status") {
  const c = remoteConfig();
  console.log(`Remota: ${c.enabled ? "accesa" : "spenta"} · server ${(await isUp()) ? "attivo" : "spento"} su ${mcpUrl()}${c.enabled && publicUrl() ? `\nURL connettore: ${publicUrl()}` : ""}`);
} else {
  console.log("uso: node scripts/remote.mjs on|off|url|status|autostart [off]");
  process.exit(2);
}
