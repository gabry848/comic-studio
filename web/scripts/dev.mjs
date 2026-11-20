#!/usr/bin/env node
/**
 * Avvio in sviluppo: server API (tsx watch, porta 3848) + client Vite (porta 5190),
 * su una copia dei dati in web/data-dev. Lo studio vero (LaunchAgent
 * com.comicstudio.studio) tiene web/data e la porta 3838: lo sviluppo non lo tocca,
 * così un riavvio di tsx watch non interrompe Claude mentre lavora.
 *
 * La copia si crea al primo avvio con un clone APFS (istantaneo, non occupa spazio
 * finché i file non cambiano). Per ripartire dai dati veri: cancella web/data-dev.
 * Controlla prima che le porte siano libere: non termina processi altrui.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WEB_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.env.WEB_PORT ??= "3848";
process.env.WEB_CLIENT_PORT ??= "5190";
process.env.COMIC_WEB_DATA_DIR ??= path.join(WEB_ROOT, "data-dev");

const ports = [Number(process.env.WEB_PORT), Number(process.env.WEB_CLIENT_PORT)];
for (const port of ports) {
  try {
    execFileSync("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN"], { stdio: "pipe" });
    console.error(`La porta ${port} è già occupata: chiudi il processo che la usa o imposta WEB_PORT / WEB_CLIENT_PORT.`);
    process.exit(1);
  } catch {
    // porta libera
  }
}

const devData = process.env.COMIC_WEB_DATA_DIR;
const realData = path.join(WEB_ROOT, "data");
if (!existsSync(devData) && existsSync(realData)) {
  console.log(`Copio i dati in ${path.relative(WEB_ROOT, devData)} (clone APFS)…`);
  execFileSync("cp", ["-cR", realData, devData]);
  // il lock e le sessioni sono dello studio vero, non della copia
  rmSync(path.join(devData, ".owner.lock"), { force: true });
  rmSync(path.join(devData, "work-sessions.json"), { force: true });
}

const children = [
  spawn("npx", ["tsx", "watch", "server/index.ts"], { stdio: "inherit" }),
  spawn("npx", ["vite"], { stdio: "inherit" }),
];
const stop = () => children.forEach((c) => c.kill("SIGTERM"));
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
for (const c of children) c.on("exit", (code) => (stop(), process.exit(code ?? 0)));
console.log(`Comic Studio Web (sviluppo, dati in ${path.relative(WEB_ROOT, devData)}): http://127.0.0.1:${ports[1]}`);
