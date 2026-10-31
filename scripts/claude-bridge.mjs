#!/usr/bin/env node
/**
 * Ponte per Claude Desktop (server MCP "locale" via stdio).
 * Claude Desktop lancia questo script; lo script:
 *  1. avvia Comic Studio in background se non è già attivo (porta COMIC_PORT, default 3737);
 *  2. collega Claude al server HTTP con mcp-remote.
 * Il server resta acceso anche chiudendo Claude, così le produzioni lunghe continuano.
 * NB: su stdout passa solo il protocollo MCP: i messaggi vanno su stderr.
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { buildExists, isUp, loadEnv, mcpUrl, ROOT, startBackground } from "./lib.mjs";

loadEnv();
const log = (m) => process.stderr.write(`[comic-studio] ${m}\n`);

if (!(await isUp())) {
  if (!buildExists()) {
    log(`Build mancante: esegui "npm run build" in ${ROOT}`);
    process.exit(1);
  }
  log("avvio del server in background…");
  if (!(await startBackground())) {
    log("il server non si è avviato: guarda data/server.log");
    process.exit(1);
  }
}
log(`collegato a ${mcpUrl()}`);

const proxy = path.join(ROOT, "node_modules", "mcp-remote", "dist", "proxy.js");
const child = spawn(process.execPath, [proxy, mcpUrl(), "--transport", "http-only", "--allow-http", "--silent"], {
  stdio: "inherit",
  env: process.env,
});
child.on("exit", (code) => process.exit(code ?? 0));
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
