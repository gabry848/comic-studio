#!/usr/bin/env node
/**
 * Registra Comic Studio in Claude Desktop (claude_desktop_config.json).
 *   npm run setup:claude            → mostra cosa farebbe
 *   npm run setup:claude -- --apply → scrive la configurazione (con backup)
 *   npm run setup:claude -- --remove → toglie comic-studio (es. se usi il connettore remoto)
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildExists, ROOT } from "./lib.mjs";

const configPath =
  process.platform === "darwin"
    ? path.join(os.homedir(), "Library", "Application Support", "Claude", "claude_desktop_config.json")
    : process.platform === "win32"
      ? path.join(process.env.APPDATA ?? "", "Claude", "claude_desktop_config.json")
      : path.join(os.homedir(), ".config", "Claude", "claude_desktop_config.json");

const entry = {
  // percorso assoluto di node: Claude Desktop non eredita il PATH della shell (nvm, brew…)
  command: process.execPath,
  args: [path.join(ROOT, "scripts", "claude-bridge.mjs")],
};

const apply = process.argv.includes("--apply") || process.argv.includes("--remove");
let config = {};
if (existsSync(configPath)) {
  try {
    config = JSON.parse(readFileSync(configPath, "utf8"));
  } catch (e) {
    console.error(`Non riesco a leggere ${configPath}: ${e.message}`);
    process.exit(1);
  }
}
config.mcpServers ??= {};
const remove = process.argv.includes("--remove");
if (remove) delete config.mcpServers["comic-studio"];
else config.mcpServers["comic-studio"] = entry;

console.log(`Configurazione di Claude Desktop: ${configPath}`);
console.log(remove ? "Rimuovo la voce comic-studio." : JSON.stringify({ mcpServers: { "comic-studio": entry } }, null, 2));
if (!buildExists()) console.log('\nATTENZIONE: manca la build, esegui prima "npm run build".');

if (!apply) {
  console.log('\nNessuna modifica fatta. Rilancia con "npm run setup:claude -- --apply" per scriverla.');
  process.exit(0);
}
mkdirSync(path.dirname(configPath), { recursive: true });
if (existsSync(configPath)) {
  const backup = `${configPath}.bak-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  copyFileSync(configPath, backup);
  console.log(`Backup: ${backup}`);
}
writeFileSync(configPath, JSON.stringify(config, null, 2));
console.log("\nFatto. Chiudi e riapri Claude Desktop: troverai 'comic-studio' tra i connettori.");
