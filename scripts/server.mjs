#!/usr/bin/env node
/**
 * node scripts/server.mjs start      → server in primo piano (con Inspector)
 * node scripts/server.mjs background → server in background
 * node scripts/server.mjs stop       → ferma il server in background
 * node scripts/server.mjs status     → è acceso?
 * node scripts/server.mjs daemon     → primo piano senza Inspector (usato dal LaunchAgent)
 */
import { isUp, loadEnv, mcpUrl, runDaemon, startBackground, startForeground, stopBackground } from "./lib.mjs";

loadEnv();
const cmd = process.argv[2] ?? "start";

if (cmd === "start") {
  startForeground(["--with-inspector"]);
  console.log(`Inspector: ${mcpUrl()}/inspector`);
} else if (cmd === "background") {
  if (await isUp()) console.log(`Già attivo su ${mcpUrl()}`);
  else console.log((await startBackground()) ? `Avviato su ${mcpUrl()}` : "Avvio fallito: guarda data/server.log");
} else if (cmd === "daemon") {
  runDaemon();
} else if (cmd === "stop") {
  console.log(stopBackground() ? "Server fermato." : "Nessun server in background trovato.");
} else if (cmd === "status") {
  console.log((await isUp()) ? `Attivo su ${mcpUrl()}` : "Spento");
} else {
  console.log("uso: node scripts/server.mjs start|background|stop|status");
  process.exit(2);
}
