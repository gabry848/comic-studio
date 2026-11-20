#!/usr/bin/env node
/**
 * Lo studio sempre acceso (macOS, LaunchAgent com.comicstudio.studio): il server
 * web in produzione su 127.0.0.1:3838, con i dati veri in web/data. È l'unico
 * proprietario dei dati; la porta MCP (com.comicstudio.server) gli inoltra le
 * chiamate di Claude. Lo sviluppo (npm run dev) gira a parte, su una copia.
 *
 *   npm run studio:install    → compila il client, installa e avvia il LaunchAgent
 *   npm run studio:restart    → ricompila il client e riavvia (dopo modifiche al codice)
 *   npm run studio:status     → è acceso?
 *   npm run studio:uninstall  → ferma lo studio e toglie l'avvio automatico
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WEB_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LABEL = "com.comicstudio.studio";
const PLIST = path.join(os.homedir(), "Library", "LaunchAgents", `${LABEL}.plist`);
const LOG = path.join(os.homedir(), "Library", "Logs", "comic-studio-studio.log");
const PORT = 3838;
const URL = `http://127.0.0.1:${PORT}`;
const domain = `gui/${process.getuid?.() ?? ""}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function isUp() {
  try {
    return (await fetch(`${URL}/api/agent/tools`, { signal: AbortSignal.timeout(1500) })).status === 401;
  } catch {
    return false;
  }
}

async function waitUp() {
  for (let i = 0; i < 120; i++) {
    if (await isUp()) return true;
    await sleep(500);
  }
  return false;
}

function buildClient() {
  console.log("Compilo il client…");
  execFileSync("npx", ["vite", "build", "--logLevel", "warn"], { cwd: WEB_ROOT, stdio: "inherit" });
}

function portBusy() {
  try {
    execFileSync("lsof", ["-nP", `-iTCP:${PORT}`, "-sTCP:LISTEN"], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

function bootout() {
  try {
    execFileSync("launchctl", ["bootout", `${domain}/${LABEL}`], { stdio: "ignore" });
  } catch {
    /* non era caricato */
  }
}

const cmd = process.argv[2] ?? "status";
if (process.platform !== "darwin" && cmd !== "status") {
  console.log("Lo studio come servizio è disponibile solo su macOS: altrove usa npm start.");
  process.exit(1);
}

if (cmd === "install") {
  bootout();
  if (portBusy()) {
    console.error(`La porta ${PORT} è occupata da un altro processo (forse un vecchio npm run dev): chiudilo e riprova.`);
    process.exit(1);
  }
  buildClient();
  mkdirSync(path.dirname(PLIST), { recursive: true });
  mkdirSync(path.dirname(LOG), { recursive: true });
  // log fuori da ~/Documents: se launchd non può aprirlo non avvia nemmeno il servizio
  writeFileSync(
    PLIST,
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${process.execPath}</string>
    <string>${path.join(WEB_ROOT, "node_modules", "tsx", "dist", "cli.mjs")}</string>
    <string>server/index.ts</string>
  </array>
  <key>WorkingDirectory</key><string>${WEB_ROOT}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>NODE_ENV</key><string>production</string>
    <key>PATH</key><string>${path.dirname(process.execPath)}:/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>${LOG}</string>
  <key>StandardErrorPath</key><string>${LOG}</string>
</dict>
</plist>
`,
  );
  execFileSync("launchctl", ["bootstrap", domain, PLIST]);
  console.log((await waitUp()) ? `Studio acceso su ${URL} (parte da solo al login). Log: ${LOG}` : `Lo studio non risponde: guarda ${LOG}`);
} else if (cmd === "restart") {
  if (!existsSync(PLIST)) {
    console.error("Lo studio non è installato: npm run studio:install");
    process.exit(1);
  }
  buildClient();
  execFileSync("launchctl", ["kickstart", "-k", `${domain}/${LABEL}`]);
  console.log((await waitUp()) ? `Studio riavviato su ${URL}` : `Lo studio non risponde: guarda ${LOG}`);
} else if (cmd === "uninstall") {
  bootout();
  if (existsSync(PLIST)) rmSync(PLIST);
  console.log("Studio fermato, avvio automatico tolto.");
} else if (cmd === "status") {
  console.log((await isUp()) ? `Studio acceso su ${URL}` : "Studio spento");
} else {
  console.log("uso: node scripts/studio.mjs install|restart|status|uninstall");
  process.exit(2);
}
