import { spawnSync } from "node:child_process";
import { closeSync, mkdirSync, openSync, readFileSync, unlinkSync, writeSync } from "node:fs";
import path from "node:path";
import { getConfig } from "./config.js";

/**
 * Un solo processo per cartella dati. Il lock delle storie (store.ts) vive in
 * memoria e la coda riprende i lavori all'avvio: due processi sulla stessa
 * cartella si sovrascriverebbero la Bibbia e genererebbero (e pagherebbero) due
 * volte le stesse immagini. Chi la usa scrive <dataDir>/.owner.lock con il suo
 * pid; un lock di un processo che non c'è più (crash, riavvio del Mac) scade.
 */

interface Owner {
  pid: number;
  role: string;
  startedAt: string;
}

const lockFile = () => path.join(getConfig().dataDir, ".owner.lock");

function readOwner(file: string): Owner | undefined {
  try {
    const o = JSON.parse(readFileSync(file, "utf8")) as Owner;
    return typeof o.pid === "number" ? o : undefined;
  } catch {
    return undefined;
  }
}

/** Il processo che ha scritto il lock è ancora vivo? Un pid riusato da un processo nato dopo non conta. */
function holds(o: Owner): boolean {
  try {
    process.kill(o.pid, 0);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EPERM") return false;
  }
  const ps = spawnSync("ps", ["-o", "lstart=", "-p", String(o.pid)], { encoding: "utf8" });
  const started = Date.parse(ps.stdout?.trim() ?? "");
  // lstart ha la precisione del secondo
  return Number.isNaN(started) || started <= Date.parse(o.startedAt) + 1000;
}

/** Prende la cartella dati per questo processo, o lancia un errore se un altro processo la sta usando. */
export function claimDataDir(role: string): void {
  const file = lockFile();
  mkdirSync(path.dirname(file), { recursive: true });
  const me: Owner = { pid: process.pid, role, startedAt: new Date().toISOString() };
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const fd = openSync(file, "wx", 0o600);
      writeSync(fd, JSON.stringify(me, null, 2));
      closeSync(fd);
      process.once("exit", () => releaseDataDir());
      return;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
    const other = readOwner(file);
    if (other && other.pid !== process.pid && holds(other)) {
      throw new Error(
        `La cartella dati ${path.dirname(file)} è già usata da ${other.role} (pid ${other.pid}, dal ${other.startedAt}): un solo processo per volta può usarla.`,
      );
    }
    try {
      unlinkSync(file);
    } catch {
      // l'ha già tolto un altro processo
    }
  }
  throw new Error(`Non riesco a prendere ${file}`);
}

/** Lascia la cartella dati, se il lock è ancora di questo processo. */
export function releaseDataDir(): void {
  const file = lockFile();
  if (readOwner(file)?.pid !== process.pid) return;
  try {
    unlinkSync(file);
  } catch {
    // già tolto
  }
}
