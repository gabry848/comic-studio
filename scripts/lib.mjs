// Funzioni condivise dagli script di avvio (JavaScript puro: girano con node, senza build).
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Carica .env del progetto e della cartella superiore (senza sovrascrivere l'ambiente). */
export function loadEnv() {
  for (const f of [path.join(ROOT, ".env"), path.join(path.dirname(ROOT), ".env")]) {
    if (existsSync(f)) {
      try {
        process.loadEnvFile(f);
      } catch {
        /* ignora */
      }
    }
  }
}

export function port() {
  return Number(process.env.COMIC_PORT ?? 3737);
}

export function dataDir() {
  return process.env.COMIC_DATA_DIR ? path.resolve(process.env.COMIC_DATA_DIR) : path.join(ROOT, "data");
}

/* ---------- modalità remota: tunnel HTTPS + percorso segreto ---------- */

const remoteFile = () => path.join(dataDir(), "remote.json");

/** { enabled, secret } — il segreto viene creato una volta e poi riusato (URL stabile). */
export function remoteConfig() {
  try {
    const c = JSON.parse(readFileSync(remoteFile(), "utf8"));
    if (typeof c.secret === "string" && /^[a-f0-9]{24,}$/.test(c.secret)) return { enabled: !!c.enabled, secret: c.secret };
  } catch {
    /* nessuna configurazione */
  }
  return { enabled: false, secret: "" };
}

export function setRemote(enabled) {
  const c = remoteConfig();
  const secret = c.secret || randomBytes(16).toString("hex");
  mkdirSync(dataDir(), { recursive: true });
  writeFileSync(remoteFile(), JSON.stringify({ enabled, secret }, null, 2), { mode: 0o600 });
  return { enabled, secret };
}

/** Percorso dell'endpoint MCP: /mcp in locale, /mcp-<segreto> in modalità remota. */
export function basePath() {
  const c = remoteConfig();
  return c.enabled ? `/mcp-${c.secret}` : "/mcp";
}

export function mcpUrl() {
  return `http://127.0.0.1:${port()}${basePath()}`;
}

/** URL pubblico del tunnel (da .mcp-use/state/tunnel.json) + percorso segreto. */
export function publicUrl() {
  try {
    const t = JSON.parse(readFileSync(path.join(ROOT, ".mcp-use", "state", "tunnel.json"), "utf8"));
    if (typeof t.public_url === "string") return `${t.public_url.replace(/\/$/, "")}${basePath()}`;
  } catch {
    /* tunnel mai avviato */
  }
  return undefined;
}

function serverEnv() {
  return { ...process.env, COMIC_BASE_PATH: basePath() };
}

export async function isUp() {
  try {
    const res = await fetch(mcpUrl(), { method: "HEAD", signal: AbortSignal.timeout(1500) });
    return res.status < 500;
  } catch {
    return false;
  }
}

export function buildExists() {
  return existsSync(path.join(ROOT, ".mcp-use", "build", "index.js"));
}

const mcpUseBin = () => path.join(ROOT, "node_modules", "mcp-use", "dist", "bin.js");

/** Avvia il server in primo piano (npm start). */
export function startForeground(extraArgs = []) {
  const child = spawn(process.execPath, [mcpUseBin(), "start", "--port", String(port()), ...extraArgs], {
    cwd: ROOT,
    stdio: "inherit",
    env: serverEnv(),
  });
  child.on("exit", (code) => process.exit(code ?? 0));
}

/** Avvia il server in background (sopravvive alla chiusura di Claude): log in data/server.log. */
export async function startBackground() {
  mkdirSync(dataDir(), { recursive: true });
  const log = openSync(path.join(dataDir(), "server.log"), "a");
  const args = [mcpUseBin(), "start", "--port", String(port())];
  if (remoteConfig().enabled) args.push("--tunnel");
  const child = spawn(process.execPath, args, {
    cwd: ROOT,
    detached: true,
    stdio: ["ignore", log, log],
    env: serverEnv(),
  });
  writeFileSync(path.join(dataDir(), "server.pid"), String(child.pid));
  child.unref();
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 500));
    if (await isUp()) return true;
  }
  return false;
}

/** Avvia il server in primo piano per il demone di sistema (LaunchAgent): niente detach. */
export function runDaemon() {
  mkdirSync(dataDir(), { recursive: true });
  // il log lo apre node, non launchd: launchd può non avere il permesso sui file in ~/Documents
  // (com.apple.macl) e allora non avvia nemmeno il servizio (exit 78 EX_CONFIG)
  const log = openSync(path.join(dataDir(), "server.log"), "a");
  const args = [mcpUseBin(), "start", "--port", String(port())];
  if (remoteConfig().enabled) args.push("--tunnel");
  const child = spawn(process.execPath, args, { cwd: ROOT, stdio: ["ignore", log, log], env: serverEnv() });
  writeFileSync(path.join(dataDir(), "server.pid"), String(process.pid));
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
  child.on("exit", (code) => process.exit(code ?? 0));
}

export function stopBackground() {
  const pidFile = path.join(dataDir(), "server.pid");
  if (!existsSync(pidFile)) return false;
  const pid = Number(readFileSync(pidFile, "utf8"));
  try {
    process.kill(-pid);
  } catch {
    try {
      process.kill(pid);
    } catch {
      return false;
    }
  }
  return true;
}
