import { listProjects, loadStory, previewDataUrl, readRoleBrief, ROLES, storyForView, studioStatus, z } from "../core.js";
import { activeLeases, finishWork, IDLE_MS, requireActive, startWork, workCall, WorkConflict, WORK_SECTIONS, type Lease } from "../work.js";
import { buildTools, TOOL_DEFS, type ToolContext } from "./tools.js";
import { isReadOnly, writesOf } from "./writes.js";

/**
 * Tool dell'agent per i client esterni (Claude Desktop, claude.ai, Claude Code)
 * che arrivano dalla porta MCP: gli stessi della chat della web app, eseguiti
 * qui, con tre adattamenti perché fuori dalla web app mancano tre cose.
 * - Il progetto aperto: i tool che lo usano senza averlo tra gli argomenti ricevono `projectId`.
 * - Il dialogo di conferma: il cestino chiede `confirmed: true`, da passare dopo aver chiesto all'utente in chat.
 * - Gli allegati della chat: i tool fatti solo di allegati restano alla web app, gli altri perdono quei parametri.
 * In più, chi modifica qualcosa lavora dentro una sessione di lavoro (work.ts):
 * ogni tool accetta `workId`, obbligatorio per quelli che scrivono.
 */

/** Restano alla web app: delega e gate (il client ha i suoi sub-agent e i suoi widget) e i tool fatti solo di allegati. */
const WEB_ONLY = new Set(["delegate", "gate", "reference_add", "cover_set_image"]);
const ATTACHMENT_PARAMS = ["attachmentId", "attachmentIds"];
/** Usano il progetto aperto e non hanno projectId tra gli argomenti. */
const NEEDS_PROJECT = new Set(["story_list", "cover_generate", "cover_approve", "cover_view"]);
/** Chiedono conferma all'utente prima di agire. */
const NEEDS_CONFIRM = new Set(["story_trash", "project_trash"]);
const DESTRUCTIVE = new Set([...NEEDS_CONFIRM, "cast_remove", "outfit_remove", "location_view_remove"]);

const PROJECT_PARAM = { type: "string", description: "Progetto su cui lavorare: qui non c'è un progetto aperto (gli id sono in project_list)" };
const CONFIRMED_PARAM = { type: "boolean", description: "true solo dopo che l'utente l'ha confermato in chat; senza, non succede niente" };
const WORK_PARAM = { type: "string", description: "Sessione di lavoro (da work_start): obbligatoria per i tool che modificano qualcosa" };

export interface ExternalResult {
  content: ({ type: "text"; text: string } | { type: "image"; data: string; mimeType: string })[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export interface CatalogTool {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  readOnly: boolean;
  destructive: boolean;
  /** "app": solo per i widget, non per il modello */
  visibility?: "app";
}

const text = (t: string): ExternalResult => ({ content: [{ type: "text", text: t }] });
const error = (t: string): ExternalResult => ({ ...text(t), isError: true });
const busy = (e: WorkConflict) => error(`${e.message} Aspetta che finisca, oppure chiedi all'utente: può togliere quella sessione dalla web app.`);

/**
 * Tool che i widget (MCP Apps) chiamano quando l'utente clicca: passano da
 * ui_action e valgono come una modifica fatta a mano, quindi non chiedono una
 * sessione di lavoro (il clic arriva dalla chat stessa in cui lavora l'agent).
 */
export const WIDGET_ACTIONS = [
  "design_approve",
  "design_generate",
  "pages_render",
  "panel_regenerate",
  "panel_review",
  "panel_update",
  "pitch_select",
  "production_cancel",
  "production_start",
  "story_export",
  "thumbnails_generate",
] as const;

const since = (iso: string) => new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
const leaseLine = (l: Lease) => `- ${l.id} · ${l.agent}: «${l.intent}» dalle ${since(l.startedAt)}${l.labels.length ? ` su ${l.labels.join(", ")}` : ""}`;

/** Tool che servono solo ai client esterni: istruzioni dei ruoli e dati per i widget (MCP Apps). */
const EXTRA: { name: string; title: string; description: string; schema: z.ZodObject; visibility?: "app"; changesState?: true; run: (args: any) => Promise<ExternalResult> }[] = [
  {
    name: "role_brief",
    title: "Istruzioni di ruolo",
    description:
      "Restituisce le istruzioni operative di un ruolo della redazione. Il regista la chiama con 'director'; ogni sub-agent la chiama con il proprio ruolo prima di lavorare.",
    schema: z.object({ role: z.enum(ROLES) }),
    run: async ({ role }) => text(await readRoleBrief(role)),
  },
  {
    name: "studio_status",
    title: "Stato dello studio",
    description:
      "Stato dello studio: motori immagine disponibili, budget speso/rimanente, progetti e storie esistenti. Usalo all'inizio di ogni sessione.",
    schema: z.object({ checkEngines: z.boolean().default(true).describe("Verifica la raggiungibilità dei motori") }),
    run: async ({ checkEngines }) => {
      const status = await studioStatus(checkEngines);
      const projects = (await listProjects()).map((p) => ({ id: p.id, name: p.name, stories: p.stories, ...(p.archived ? { archived: true } : {}) }));
      return text(`Stato di Comic Studio\n${JSON.stringify({ ...status, projects }, null, 2)}`);
    },
  },
  {
    name: "ui_action",
    title: "Azione da un widget",
    description: "Uso interno dei widget: esegue il clic dell'utente (approva, rigenera, produci, esporta…).",
    schema: z.object({ tool: z.enum(WIDGET_ACTIONS), args: z.record(z.string(), z.unknown()).default({}) }),
    visibility: "app",
    changesState: true,
    run: async ({ tool, args }) => {
      const [t] = buildTools([tool], context(undefined, false));
      const out = await t!.execute(`ui_${Date.now()}`, args);
      return { content: out.content as ExternalResult["content"] };
    },
  },
  {
    name: "ui_snapshot",
    title: "Dati per il widget",
    description: "Uso interno dei widget: Bibbia compatta della storia.",
    schema: z.object({ storyId: z.string() }),
    visibility: "app",
    run: async ({ storyId }) => ({ ...text("ok"), structuredContent: { story: storyForView(await loadStory(storyId)) as unknown as Record<string, unknown> } }),
  },
  {
    name: "ui_image",
    title: "Immagine per il widget",
    description: "Uso interno dei widget: anteprima JPEG di un'immagine della storia come data URL.",
    schema: z.object({ storyId: z.string(), file: z.string(), maxSide: z.number().int().min(128).max(2048).default(512) }),
    visibility: "app",
    run: async ({ storyId, file, maxSide }) => ({ ...text("ok"), structuredContent: { dataUrl: await previewDataUrl(storyId, file, maxSide) } }),
  },
  {
    name: "work_start",
    title: "Apri una sessione di lavoro",
    changesState: true,
    description:
      "Apri una sessione di lavoro prima di modificare un progetto o una storia: le sezioni che prendi restano in sola lettura per gli altri (web app, altri agent) finché non chiami work_done. Dichiara le sezioni che pensi di toccare; quelle che non hai dichiarato si aggiungono da sole quando scrivi, se sono libere. Se una sezione è occupata ti dice da chi. Con workId allarga una sessione già aperta.",
    schema: z.object({
      projectId: z.string().optional().describe("progetto su cui lavori"),
      storyId: z.string().optional().describe("storia su cui lavori"),
      sections: z
        .array(z.enum(WORK_SECTIONS))
        .default([])
        .describe(
          "sezioni che modificherai: characters, locations, props, style, narrative, plot (soggetti, scene, sceneggiatura), storyboard, production, reader della storia; info (nome, idea, copertina) e bible del progetto; all = tutta la storia, o tutto il progetto senza storyId. Prendi solo quello che serve",
        ),
      intent: z.string().min(1).describe("cosa stai per fare, in una frase: la legge l'utente nella web app"),
      agent: z.string().optional().describe("chi sei, es. «Claude Desktop» o «Claude Code»"),
      workId: z.string().optional().describe("per allargare una sessione già aperta"),
    }),
    run: async (a) => {
      try {
        const l = await startWork(a);
        return {
          ...text(
            `Sessione ${l.id} ${a.workId ? "allargata" : "aperta"}${l.labels.length ? ` su ${l.labels.join(", ")}` : ""}. Passa workId="${l.id}" a ogni tool che modifica qualcosa. Quando hai finito chiudila con work_done e un riassunto per l'utente; dopo ${IDLE_MS / 60_000} minuti senza chiamate scade da sola.`,
          ),
          structuredContent: { workId: l.id, sections: l.labels },
        };
      } catch (e) {
        if (e instanceof WorkConflict) return busy(e);
        throw e;
      }
    },
  },
  {
    name: "work_done",
    title: "Chiudi la sessione di lavoro",
    changesState: true,
    description: "Chiudi la sessione di lavoro quando hai finito le modifiche: le sezioni tornano libere e l'utente vede il tuo riassunto nella web app.",
    schema: z.object({
      workId: z.string().describe("la sessione da chiudere"),
      summary: z.string().min(1).describe("cosa hai fatto, in poche righe: lo legge l'utente"),
    }),
    run: async ({ workId, summary }) => {
      const l = await finishWork(workId, summary);
      return text(`Sessione ${l.id} chiusa: ${l.labels.length ? `${l.labels.join(", ")} di nuovo liberi` : "nessuna sezione era presa"}.`);
    },
  },
  {
    name: "work_status",
    title: "Chi sta lavorando",
    description: "Elenca le sessioni di lavoro aperte (agent esterni e agent della web app): chi, su cosa, da quando.",
    schema: z.object({}),
    run: async () => {
      const open = activeLeases();
      return text(open.length ? `Sessioni aperte:\n${open.map(leaseLine).join("\n")}` : "Nessuna sessione aperta: tutto è libero.");
    },
  },
];

const sharedNames = () => TOOL_DEFS.map((d) => d.name).filter((n) => !WEB_ONLY.has(n));

function context(projectId: string | undefined, confirmed: boolean): ToolContext {
  return {
    projectId,
    attachment: () => {
      throw new Error("Gli allegati della chat non arrivano da qui: carica l'immagine nella web app");
    },
    gate: () => ({ wait: false }),
    delegate: async () => {
      throw new Error("Da qui non si delega: usa i sub-agent del tuo client");
    },
    confirm: async () => confirmed,
  };
}

/** Lo schema della chat adattato: senza allegati, con projectId e confirmed dove servono. */
function externalSchema(name: string, schema: Record<string, any>): Record<string, unknown> {
  const properties: Record<string, unknown> = Object.fromEntries(Object.entries(schema.properties ?? {}).filter(([k]) => !ATTACHMENT_PARAMS.includes(k)));
  if (NEEDS_PROJECT.has(name)) properties.projectId = PROJECT_PARAM;
  if (NEEDS_CONFIRM.has(name)) properties.confirmed = CONFIRMED_PARAM;
  properties.workId = WORK_PARAM;
  const { required: _required, ...rest } = schema;
  const required = ((schema.required ?? []) as string[]).filter((k) => k in properties);
  return { ...rest, properties, ...(required.length ? { required } : {}) };
}

const jsonSchema = (schema: z.ZodObject) => {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema, { io: "input" }) as Record<string, unknown>;
  return rest;
};

export function externalCatalog(): CatalogTool[] {
  const shared = buildTools(sharedNames(), context(undefined, false)).map((t) => ({
    name: t.name,
    title: t.label,
    description: t.description,
    inputSchema: externalSchema(t.name, { ...t.parameters }),
    readOnly: isReadOnly(t.name),
    destructive: DESTRUCTIVE.has(t.name),
  }));
  const extra = EXTRA.map((t) => ({
    name: t.name,
    title: t.title,
    description: t.description,
    inputSchema: jsonSchema(t.schema),
    readOnly: !t.changesState,
    destructive: false,
    visibility: t.visibility,
  }));
  return [...shared, ...extra];
}

/**
 * Esegue un tool per un client esterno. Il progetto di lavoro è quello della
 * sessione (o `projectId` delle opzioni); un projectId tra gli argomenti vince.
 */
export async function callExternal(name: string, rawArgs: Record<string, unknown>, opts: { projectId?: string; signal?: AbortSignal } = {}): Promise<ExternalResult> {
  try {
    const extra = EXTRA.find((t) => t.name === name);
    if (extra) return await extra.run(extra.schema.parse(rawArgs));
    if (!sharedNames().includes(name)) return error(`Tool sconosciuto: ${name}`);

    const args = { ...rawArgs };
    for (const k of ATTACHMENT_PARAMS) delete args[k];
    const workId = typeof args.workId === "string" ? args.workId : undefined;
    delete args.workId;
    let projectId = opts.projectId;
    if (NEEDS_PROJECT.has(name)) {
      if (typeof args.projectId === "string") projectId = args.projectId;
      delete args.projectId;
    }
    let confirmed = false;
    if (NEEDS_CONFIRM.has(name)) {
      confirmed = args.confirmed === true;
      delete args.confirmed;
      if (!confirmed) return error("Serve la conferma dell'utente: chiediglielo in chat e richiama con confirmed: true. Per ora non è cambiato niente.");
    }

    // sessione di lavoro: dà il progetto, si rinnova a ogni chiamata e per chi scrive prende gli ambiti
    const lease = workId ? requireActive(workId) : undefined;
    projectId ??= lease?.projectId;
    const targets = isReadOnly(name) ? [] : (writesOf(name, args, { projectId }) ?? []);
    if (targets.length && !lease)
      return error(
        `${name} modifica il progetto: prima apri una sessione con work_start (projectId o storyId, sections, intent) e passa il workId che ti restituisce. Così l'utente vede cosa stai toccando e nessuno ci lavora sopra nello stesso momento.`,
      );
    const added = lease ? await workCall(lease.id, targets) : [];

    const [tool] = buildTools([name], context(projectId, confirmed));
    const out = await tool!.execute(`ext_${Date.now()}`, args, opts.signal);
    const content = out.content as ExternalResult["content"];
    if (added.length) content.push({ type: "text", text: `(Sessione ${workId} allargata a: ${added.join(", ")})` });
    return { content };
  } catch (e) {
    if (e instanceof WorkConflict) return busy(e);
    return error(`Errore: ${e instanceof z.ZodError ? z.prettifyError(e) : (e as Error).message}`);
  }
}
