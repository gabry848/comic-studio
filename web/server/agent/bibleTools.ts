import {
  attachStoryToBible,
  bibleOverview,
  bibleSynced,
  importProjectBible,
  keepInStory,
  loadStory,
  promoteToProject,
  setStyleInherit,
  useFromProject,
  z,
  type Story,
} from "../core.js";
import type { ToolContext, ToolDef } from "./tools.js";

/**
 * Tool e contesto della Bibbia del progetto: personaggi, ambienti e stili
 * comuni a tutte le storie, usati da ogni storia con lo stesso id.
 */

const storyId = z.string().describe("id della storia");
const kind = z.enum(["character", "location"]);

const json = (v: unknown) => JSON.stringify(v, null, 1);

function def<S extends z.ZodObject>(d: ToolDef<S>): ToolDef {
  return d as unknown as ToolDef;
}

async function projectOf(a: { projectId?: string; storyId?: string }, ctx: ToolContext): Promise<string> {
  const pid = a.projectId ?? (a.storyId ? (await loadStory(a.storyId)).projectId : undefined) ?? ctx.projectId;
  if (!pid) throw new Error("Serve un progetto: passa projectId o lo storyId di una sua storia");
  return pid;
}

export const BIBLE_TOOL_DEFS: ToolDef[] = [
  def({
    name: "project_bible",
    label: "Leggi la Bibbia del progetto",
    description:
      "Bibbia del progetto: personaggi e ambienti comuni a tutte le storie (con le storie che li usano), se ha stile grafico e narrativo, e le storie nate prima della Bibbia. La Bibbia è una storia nascosta (bibleId): per creare o disegnare personaggi e ambienti del progetto usa i soliti tool (cast_upsert, design_generate, outfit_*...) con storyId = bibleId.",
    schema: z.object({ projectId: z.string().optional(), storyId: storyId.optional() }),
    run: async (a, ctx) => `${JSON.stringify(await bibleOverview(await projectOf(a, ctx)), null, 1)}`,
  }),
  def({
    name: "project_use",
    label: "Usa un elemento del progetto",
    description:
      "Usa in una storia un personaggio o un ambiente della Bibbia del progetto (on=true), con tutte le sue immagini; on=false lo toglie dalla storia (resta nel progetto). Non si può togliere se è nelle vignette.",
    schema: z.object({ storyId, kind, id: z.string().describe("id dell'elemento nel progetto"), on: z.boolean().default(true) }),
    run: async (a) => {
      await useFromProject(a.storyId, a.kind, a.id, a.on);
      await bibleSynced();
      return a.on ? `${a.id} ora è anche in questa storia.` : `${a.id} tolto dalla storia (resta nel progetto).`;
    },
  }),
  def({
    name: "project_promote",
    label: "Porta nel progetto",
    description:
      "Porta nella Bibbia del progetto un personaggio o un ambiente che finora era solo di questa storia, così lo possono usare anche le altre. Protagonisti, personaggi principali e ambienti nuovi ci vanno già da soli.",
    schema: z.object({ storyId, kind, id: z.string() }),
    run: async (a) => {
      const r = await promoteToProject(a.storyId, a.kind, a.id);
      await bibleSynced();
      return r.adopted ? `Nel progetto c'era già ${a.id}: ora la storia usa quello del progetto.` : `${a.id} ora è nel progetto.`;
    },
  }),
  def({
    name: "project_keep_local",
    label: "Tieni solo nella storia",
    description: "Stacca un personaggio o un ambiente dal progetto: resta in questa storia come copia sua e le modifiche non salgono più nel progetto.",
    schema: z.object({ storyId, kind, id: z.string() }),
    run: async (a) => {
      await keepInStory(a.storyId, a.kind, a.id);
      return `${a.id} ora è solo di questa storia.`;
    },
  }),
  def({
    name: "style_inherit",
    label: "Stile del progetto o della storia",
    description:
      "Stile grafico (what=style) o narrativo (what=narrative) di una storia: inherit=true usa quello del progetto (e le modifiche fatte nella storia valgono per tutto il progetto); inherit=false lo personalizza solo per questa storia, es. un episodio con un altro tono o un flashback in un altro stile. Chiedi prima all'utente se non è chiaro.",
    schema: z.object({ storyId, what: z.enum(["style", "narrative"]), inherit: z.boolean() }),
    run: async (a) => {
      await setStyleInherit(a.storyId, a.what, a.inherit);
      await bibleSynced();
      return a.inherit ? "Ora la storia usa lo stile del progetto." : "Ora la storia ha uno stile suo: le modifiche restano qui.";
    },
  }),
  def({
    name: "project_import",
    label: "Importa le storie nel progetto",
    description: "Porta nella Bibbia del progetto tutto quello che è solo nelle storie: personaggi (comparse comprese), ambienti, stile grafico e narrativo. Gli stili della prima storia diventano quelli del progetto; le storie con stili diversi li tengono come personalizzati. Solo su richiesta dell'utente.",
    schema: z.object({ projectId: z.string().optional(), storyId: storyId.optional() }),
    run: async (a, ctx) => {
      const r = await importProjectBible(await projectOf(a, ctx));
      return json(r);
    },
  }),
  def({
    name: "project_attach_story",
    label: "Collega la storia alla Bibbia",
    description:
      "Collega alla Bibbia del progetto una storia nata prima: protagonisti, personaggi principali e ambienti salgono nel progetto; dove il progetto ha già lo stesso elemento, vale quello del progetto. Gli stili restano quelli della storia (personalizzati se diversi da quelli del progetto). Solo su richiesta dell'utente.",
    schema: z.object({ storyId }),
    run: async (a) => {
      const r = await attachStoryToBible(a.storyId);
      return `Storia collegata: ${r.characters} personaggi e ${r.locations} ambienti in comune con il progetto.`;
    },
  }),
];

export const BIBLE_TOOLS = BIBLE_TOOL_DEFS.map((d) => d.name);

/** Righe del blocco <contesto>: cosa viene dalla Bibbia del progetto in questa storia. */
export async function bibleContext(s: Story): Promise<string[]> {
  if (!s.projectId) return [];
  if (s.kind === "bible") {
    return [
      "Stai lavorando nella BIBBIA DEL PROGETTO: personaggi, ambienti, stile grafico e narrativo comuni a tutte le storie. Quello che crei o cambi qui arriva in ogni storia che lo usa. Non ha trama né tavole.",
    ];
  }
  if (!s.projectLinks.enabled) return ["Storia nata prima della Bibbia del progetto: cast e stili sono solo suoi (project_attach_story la collega, solo se l'utente lo chiede)."];
  const o = await bibleOverview(s.projectId).catch(() => undefined);
  if (!o) return [];
  const l = s.projectLinks;
  const names = (ids: string[], list: { id: string; name: string }[]) => ids.map((id) => list.find((x) => x.id === id)?.name ?? id).join(", ") || "nessuno";
  const unused = [...o.characters.filter((c) => !l.characters.includes(c.id)), ...o.locations.filter((x) => !l.locations.includes(x.id))].map((x) => x.name);
  return [
    `Bibbia del progetto (storyId ${o.bibleId}): in questa storia vengono dal progetto i personaggi ${names(l.characters, o.characters)} e gli ambienti ${names(l.locations, o.locations)}; modificarli qui li cambia in tutto il progetto.`,
    `Stile grafico ${l.style ? "del progetto" : "personalizzato per questa storia"}, stile narrativo ${l.narrative ? "del progetto" : "personalizzato per questa storia"}.`,
    ...(unused.length ? [`Nel progetto ci sono anche, non usati qui: ${unused.join(", ")} (project_use per usarli).`] : []),
  ];
}
