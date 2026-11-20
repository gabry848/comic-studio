/**
 * Comic Studio — porta MCP verso lo studio della web app (vedi reports/piano-unificazione-mcp-web.md).
 * Non legge né scrive dati: all'avvio chiede allo studio web il catalogo dei tool
 * (gli stessi della chat della web app) e inoltra ogni chiamata allo studio, che
 * resta l'unico proprietario di dati, coda ed eventi. Tiene qui solo i widget,
 * i cui clic passano da ui_action.
 *
 * Lo studio va acceso prima (LaunchAgent com.comicstudio.studio, oppure `npm start` in web/).
 * Un tool nuovo o uno schema cambiato nello studio richiedono il riavvio di questa porta.
 *
 * COMIC_STUDIO_URL: indirizzo dello studio (default http://127.0.0.1:3838)
 * COMIC_AGENT_TOKEN_FILE: token dello studio (default web/data/agent-token)
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { isBuilding, MCPServer, type CallToolResult } from "mcp-use";
import { z } from "zod";

const STUDIO = (process.env.COMIC_STUDIO_URL ?? "http://127.0.0.1:3838").replace(/\/$/, "");
const TOKEN_FILE = process.env.COMIC_AGENT_TOKEN_FILE ?? path.resolve("web", "data", "agent-token");

interface CatalogTool {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  readOnly: boolean;
  destructive: boolean;
  visibility?: "app";
}

function token(): string {
  try {
    return readFileSync(TOKEN_FILE, "utf8").trim();
  } catch {
    throw new Error(`Token dello studio non trovato in ${TOKEN_FILE}: lo crea lo studio web all'avvio`);
  }
}

async function studio<T>(pathname: string, init?: RequestInit): Promise<T> {
  const headers = { "content-type": "application/json", "x-comic-agent-token": token() };
  let res: Response;
  try {
    res = await fetch(`${STUDIO}/api/agent${pathname}`, { ...init, headers });
  } catch {
    throw new Error(`Lo studio di Comic Studio non risponde su ${STUDIO}: va acceso (npm run dev o npm start in web/)`);
  }
  if (!res.ok) throw new Error(`Studio ${res.status}: ${await res.text()}`);
  return (await res.json()) as T;
}

const call = (name: string, args: unknown) =>
  studio<CallToolResult>(`/tools/${name}`, { method: "POST", body: JSON.stringify({ args }) }).catch(
    (e): CallToolResult => ({ isError: true, content: [{ type: "text", text: (e as Error).message }] }),
  );

export const server = new MCPServer({
  name: "comic-studio",
  title: "Comic Studio",
  version: "2.0.0",
  description: "Redazione di fumetti con AI: gli stessi progetti, storie e strumenti della web app di Comic Studio.",
  instructions: [
    "Comic Studio è una redazione di fumetti. Tu sei il REGISTA: parli con l'utente, decidi e deleghi ai sub-agent specializzati.",
    "Prima di iniziare una storia chiama role_brief con role='director' e segui quel flusso (o la skill comic-director se disponibile).",
    "Ogni sub-agent deve chiamare role_brief con il proprio ruolo prima di lavorare.",
    "I progetti e le storie sono quelli della web app: project_list e story_list li elencano.",
    "Prima di modificare qualcosa apri una sessione con work_start (progetto o storia, sezioni che toccherai, cosa fai) e passa il workId a ogni tool che scrive. Le sezioni che prendi restano in sola lettura per gli altri; quando hai finito chiudi con work_done e un riassunto. Se una sezione è occupata o la sessione è stata tolta dall'utente, fermati e diglielo.",
    "Qui non c'è un progetto aperto: dove un tool lo chiede, passa projectId.",
    "Il cestino (story_trash, project_trash) agisce solo con confirmed: true, dopo che l'utente l'ha confermato in chat.",
    "Le immagini allegate in questa chat non arrivano allo studio: per usarle come riferimento l'utente le carica nella web app.",
    "Lo stato vive nella Bibbia della storia (story_get): non tenere tutto nel tuo contesto.",
    "Ai gate (scelta del soggetto, approvazione del cast, storyboard) mostra il widget e aspetta la scelta dell'utente.",
  ].join("\n"),
  basePath: process.env.COMIC_BASE_PATH || "/mcp",
  icons: [{ src: "icon.svg", mimeType: "image/svg+xml", sizes: ["512x512"] }],
});

/** Tool che la conversione da JSON Schema non ha saputo ricostruire (nome → motivo). */
export const skipped: Record<string, string> = {};

/** Il catalogo dello studio. All'avvio del Mac porta e studio partono insieme: si riprova per un minuto. */
async function loadCatalog(): Promise<CatalogTool[]> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await studio<CatalogTool[]>("/tools");
    } catch (e) {
      if (attempt >= 30) throw e;
      if (attempt === 1) console.warn(`[comic-studio] ${(e as Error).message}. Riprovo per un minuto…`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

/** Tool dei widget registrati più sotto con i loro tipi (servono ai widget in views/). */
const TYPED = new Set(["ui_snapshot", "ui_image", "ui_action"]);

const catalog = isBuilding() ? [] : await loadCatalog();
for (const t of catalog) {
  if (TYPED.has(t.name)) continue;
  let inputSchema: z.ZodObject;
  try {
    inputSchema = z.fromJSONSchema(t.inputSchema as z.core.JSONSchema.JSONSchema) as z.ZodObject;
  } catch (e) {
    skipped[t.name] = (e as Error).message;
    continue;
  }
  server.tool(
    {
      name: t.name,
      title: t.title,
      description: t.description,
      inputSchema,
      annotations: { readOnlyHint: t.readOnly, destructiveHint: t.destructive, openWorldHint: false },
      ...(t.visibility ? { visibility: t.visibility } : {}),
    },
    async (args) => call(t.name, args),
  );
}
if (Object.keys(skipped).length) console.warn(`[comic-studio] tool non convertiti: ${JSON.stringify(skipped)}`);

// --- widget (MCP Apps): restano qui, i dati arrivano dallo studio con ui_snapshot e ui_image

const appOnly = { visibility: "app" as const, annotations: { readOnlyHint: true, openWorldHint: false } };

export const uiSnapshot = server.tool(
  {
    name: "ui_snapshot",
    title: "Dati per il widget",
    description: "Uso interno dei widget: Bibbia compatta della storia.",
    inputSchema: z.object({ storyId: z.string() }),
    outputSchema: z.object({ story: z.record(z.string(), z.unknown()) }),
    ...appOnly,
  },
  async (args) => call("ui_snapshot", args) as never,
);

export const uiImage = server.tool(
  {
    name: "ui_image",
    title: "Immagine per il widget",
    description: "Uso interno dei widget: anteprima JPEG di un'immagine della storia come data URL.",
    inputSchema: z.object({ storyId: z.string(), file: z.string(), maxSide: z.number().int().min(128).max(2048).default(512) }),
    outputSchema: z.object({ dataUrl: z.string() }),
    ...appOnly,
  },
  async (args) => call("ui_image", args) as never,
);

export const uiAction = server.tool(
  {
    name: "ui_action",
    title: "Azione da un widget",
    description: "Uso interno dei widget: esegue il clic dell'utente (approva, rigenera, produci, esporta…).",
    inputSchema: z.object({ tool: z.string(), args: z.record(z.string(), z.unknown()).default({}) }),
    visibility: "app",
    annotations: { readOnlyHint: false, openWorldHint: false },
  },
  async (args) => {
    const r = await call("ui_action", args);
    // useCallTool non guarda isError: l'errore dello studio diventa un'eccezione nel widget
    if (r.isError) throw new Error(r.content.map((c) => (c.type === "text" ? c.text : "")).join("\n"));
    return r;
  },
);

const ViewOutput = z.object({ storyId: z.string(), title: z.string(), phase: z.string(), page: z.number().optional(), summary: z.string() });
const csp = { resourceDomains: ["https://fonts.googleapis.com", "https://fonts.gstatic.com"] };

interface ViewStory {
  id: string;
  title: string;
  phase: string;
  pitches: { id: string; title: string; review: { rank: number } | null }[];
  characters: { name: string; role: string; approvedId: string | null }[];
  locations: unknown[];
  pages: { rendered: string | null }[];
  production: { panels: number; approved: number; review: number; queued: number; generating: number; failed: number };
}

async function viewResult(storyId: string, summary: (s: ViewStory) => string, page?: number) {
  const r = await call("ui_snapshot", { storyId });
  if (r.isError) return { isError: true as const, content: r.content };
  const s = (r.structuredContent as { story: ViewStory }).story;
  const data = { storyId: s.id, title: s.title, phase: s.phase, page, summary: summary(s) };
  return { content: [{ type: "text" as const, text: data.summary }], structuredContent: data };
}

const readOnly = { readOnlyHint: true, openWorldHint: false };

export const showPitches = server.tool(
  {
    name: "show_pitches",
    title: "Mostra i soggetti",
    description:
      "Mostra all'utente il confronto dei pitch con punteggi e critica del Critico. L'utente sceglie dal widget (il messaggio arriverà in chat) o risponde a voce.",
    inputSchema: z.object({ storyId: z.string() }),
    outputSchema: ViewOutput,
    view: { name: "pitch-board", description: "Confronto dei soggetti con scelta", prefersBorder: false, csp },
    annotations: readOnly,
  },
  async ({ storyId }) =>
    viewResult(
      storyId,
      (s) =>
        `Widget dei soggetti mostrato: ${s.pitches.length} pitch (${s.pitches.map((p) => `${p.id} «${p.title}»${p.review ? ` #${p.review.rank}` : ""}`).join(", ")}). Aspetta la scelta dell'utente.`,
    ),
);

export const showCast = server.tool(
  {
    name: "show_cast",
    title: "Mostra cast e luoghi",
    description:
      "Mostra all'utente le model sheet dei personaggi e i luoghi, con approvazione e rigenerazione. Si aggiorna da solo mentre le immagini vengono generate.",
    inputSchema: z.object({ storyId: z.string() }),
    outputSchema: ViewOutput,
    view: { name: "cast-board", description: "Model sheet dei personaggi e luoghi", prefersBorder: false, csp },
    annotations: readOnly,
  },
  async ({ storyId }) =>
    viewResult(storyId, (s) => {
      const pending = s.characters.filter((c) => c.role !== "extra" && !c.approvedId).map((c) => c.name);
      return `Widget del cast mostrato: ${s.characters.length} personaggi, ${s.locations.length} luoghi. ${pending.length ? `Da approvare: ${pending.join(", ")}.` : "Tutti approvati."}`;
    }),
);

export const showStoryboard = server.tool(
  {
    name: "show_storyboard",
    title: "Mostra storyboard e produzione",
    description:
      "Mostra le tavole impaginate con lo stato di ogni vignetta (bozza, in coda, in generazione, da rivedere, approvata). Si aggiorna in tempo reale durante la produzione; l'utente può rigenerare o approvare le vignette.",
    inputSchema: z.object({ storyId: z.string(), page: z.number().int().optional() }),
    outputSchema: ViewOutput,
    view: { name: "storyboard", description: "Tavole impaginate e produzione in tempo reale", prefersBorder: false, csp },
    annotations: readOnly,
  },
  async ({ storyId, page }) =>
    viewResult(
      storyId,
      (s) => {
        const p = s.production;
        return `Storyboard mostrato: ${s.pages.length} tavole, ${p.panels} vignette (approvate ${p.approved}, da rivedere ${p.review}, in coda ${p.queued + p.generating}, fallite ${p.failed}).`;
      },
      page,
    ),
);

export const showReader = server.tool(
  {
    name: "show_reader",
    title: "Leggi il fumetto",
    description: "Apre il lettore del fumetto: sfoglia le tavole composte con il lettering ed esporta in PDF/CBZ. Prima chiama pages_render.",
    inputSchema: z.object({ storyId: z.string(), page: z.number().int().optional() }),
    outputSchema: ViewOutput,
    view: { name: "reader", description: "Lettore del fumetto finito", prefersBorder: false, csp },
    annotations: readOnly,
  },
  async ({ storyId, page }) =>
    viewResult(storyId, (s) => `Lettore aperto su «${s.title}»: ${s.pages.filter((p) => p.rendered).length}/${s.pages.length} tavole composte.`, page),
);

export default server;
