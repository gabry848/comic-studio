import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Ambiente del servizio web, da importare per primo: la web app usa una
 * cartella dati sua (web/data), separata da quella del server MCP, con il
 * proprio registro spese e il proprio tetto di budget.
 */

export const WEB_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const WEB_DATA_DIR = process.env.COMIC_WEB_DATA_DIR ?? path.join(WEB_ROOT, "data");
export const WEB_PORT = Number(process.env.WEB_PORT ?? 3838);
export const WEB_HOST = "127.0.0.1";

process.env.COMIC_DATA_DIR = WEB_DATA_DIR;
