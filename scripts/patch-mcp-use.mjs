#!/usr/bin/env node
/**
 * Corregge il tunnel di @mcp-use/cli (eseguito in automatico da "npm install").
 *
 * Il client del tunnel chiude il WebSocket con codici 1003/1008/1009/1011, ma il
 * WebSocket di Node accetta solo 1000 o 3000-4999: close() lancia "invalid code"
 * e il server crasha. Succede per esempio quando il Mac va in standby e il
 * keepalive scade. Con 4003/4008/4009/4011 la chiusura va a buon fine e il
 * tunnel si ricollega da solo.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ROOT } from "./lib.mjs";

const dir = path.join(ROOT, "node_modules", "@mcp-use", "cli", "dist");
let patched = 0;
if (existsSync(dir)) {
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".js")) continue;
    const file = path.join(dir, name);
    const src = readFileSync(file, "utf8");
    if (!src.includes("Tunnel keepalive timed out")) continue;
    const out = src.replace(/\.close\(10(03|08|09|11),/g, ".close(40$1,");
    if (out !== src) {
      writeFileSync(file, out);
      patched++;
    }
  }
}
console.log(patched ? `[comic-studio] tunnel mcp-use corretto (${patched} file)` : "[comic-studio] tunnel mcp-use: niente da correggere");
