#!/usr/bin/env node
/**
 * Avvio in sviluppo: server API (tsx watch, porta 3838) + client Vite (porta 5180).
 * Controlla prima che le porte siano libere: non termina processi altrui.
 */
import { execFileSync, spawn } from "node:child_process";

const ports = [Number(process.env.WEB_PORT ?? 3838), Number(process.env.WEB_CLIENT_PORT ?? 5180)];
for (const port of ports) {
  try {
    execFileSync("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN"], { stdio: "pipe" });
    console.error(`La porta ${port} è già occupata: chiudi il processo che la usa o imposta WEB_PORT / WEB_CLIENT_PORT.`);
    process.exit(1);
  } catch {
    // porta libera
  }
}

const children = [
  spawn("npx", ["tsx", "watch", "server/index.ts"], { stdio: "inherit" }),
  spawn("npx", ["vite"], { stdio: "inherit" }),
];
const stop = () => children.forEach((c) => c.kill("SIGTERM"));
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
for (const c of children) c.on("exit", (code) => (stop(), process.exit(code ?? 0)));
console.log(`Comic Studio Web: http://127.0.0.1:${ports[1]}`);
