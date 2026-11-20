import { Hono, type Context, type MiddlewareHandler } from "hono";
import type { StorySection, WriteTarget } from "../agent/writes.js";
import { activeLeases, blockerOf, revokeWork } from "../work.js";

/**
 * Sessioni di lavoro per l'interfaccia (elenco e revoca) e la guardia sulle
 * modifiche fatte a mano: una richiesta che scrive in una sezione occupata da
 * un agent riceve 423. La guardia legge solo metodo e percorso (più storyId e
 * kind del corpo per la libreria): le route nuove senza regola valgono come
 * «tutta la storia» o «tutto il progetto», così restano protette.
 */

export const work = new Hono();

work.get("/", (c) => c.json(activeLeases()));
work.post("/:id/revoke", async (c) => c.json(await revokeWork(c.req.param("id"))));

const KIND: Record<string, StorySection> = { character: "characters", location: "locations", prop: "props", style: "style", narrative: "narrative" };
const CAST: StorySection[] = ["characters", "locations", "props"];

/** Regole per /stories/:sid<resto>: le sezioni scritte, "all" (tutta la storia) o "read" (non scrive). */
const STORY_RULES: { method?: string; re: RegExp; sections: (m: RegExpMatchArray) => StorySection[] | "all" | "read" }[] = [
  { method: "PATCH", re: /^$/, sections: () => ["plot", "style"] },
  { method: "DELETE", re: /^$/, sections: () => "all" },
  { re: /^\/impact$/, sections: () => "read" },
  { re: /^\/cast$/, sections: () => CAST },
  { re: /^\/cast\/character\/[^/]+\/(outfits|body)/, sections: () => ["characters"] },
  { re: /^\/cast\/location\/[^/]+\/views/, sections: () => ["locations"] },
  { re: /^\/cast\/(character|location|prop)\//, sections: (m) => [KIND[m[1]!]!] },
  { re: /^\/design/, sections: () => CAST },
  { re: /^\/cover/, sections: () => ["reader"] },
  { re: /^\/style\//, sections: () => ["style"] },
  { re: /^\/narrative/, sections: () => ["narrative"] },
  { re: /^\/pitches\//, sections: () => ["plot"] },
  { re: /^\/script$/, sections: () => ["plot", "storyboard"] },
  { re: /^\/(layout|thumbnails)$/, sections: () => ["storyboard"] },
  { re: /^\/panels\/[^/]+\/(regenerate|review)$/, sections: () => ["production"] },
  { method: "PATCH", re: /^\/panels\/[^/]+$/, sections: () => ["storyboard"] },
  { re: /^\/(production|pages)(\/|$)/, sections: () => ["production"] },
  { re: /^\/(render|export)$/, sections: () => ["reader"] },
  { re: /^\/outdated\//, sections: () => [...CAST, "storyboard", "production"] },
  // usa, porta nel progetto, tieni locale, eredita, collega: tocca ciò che passa dalla Bibbia
  { re: /^\/bible\//, sections: () => [...CAST, "style", "narrative"] },
];

/** Prefissi che non passano dalla guardia: agent (controllati tool per tool), chat, impostazioni, sessioni. */
const UNGUARDED = /^\/(agent|chats|work|settings|providers|events|status|import)(\/|$)/;

async function targetsOf(c: Context): Promise<WriteTarget[]> {
  const p = c.req.path.replace(/^\/api/, "");
  const method = c.req.method;
  if (UNGUARDED.test(p)) return [];

  let m = /^\/stories\/([^/]+)(.*)$/.exec(p);
  if (m) {
    const [, storyId, rest] = m as unknown as [string, string, string];
    const rule = STORY_RULES.find((r) => (!r.method || r.method === method) && r.re.test(rest));
    const sections = rule ? rule.sections(rest.match(rule.re)!) : "all";
    if (sections === "read") return [];
    return sections === "all" ? [{ storyId, section: "all" }] : sections.map((section) => ({ storyId, section }));
  }

  m = /^\/projects\/([^/]+)(.*)$/.exec(p);
  if (m) {
    const [, projectId, rest] = m as unknown as [string, string, string];
    if (/^\/bible\//.test(rest)) return [{ projectId, section: "bible" }];
    if ((method === "PATCH" && rest === "") || /^\/(cover|stories$|attach$)/.test(rest)) return [{ projectId, section: "info" }];
    return [{ projectId, section: "all" }];
  }

  if (/^\/library\/publish$/.test(p)) return [{ shared: "library" }];
  if (/^\/library\//.test(p)) {
    const b = (await c.req.json().catch(() => ({}))) as { storyId?: string; kind?: string };
    if (!b.storyId) return [];
    return [{ storyId: b.storyId, section: (b.kind && KIND[b.kind]) || "all" }];
  }
  if (/^\/trash\//.test(p)) return [{ shared: "trash" }];
  return [];
}

export const workGuard: MiddlewareHandler = async (c, next) => {
  if (c.req.method === "GET" || c.req.method === "HEAD" || c.req.method === "OPTIONS") return next();
  const targets = await targetsOf(c);
  const conflict = targets.length ? await blockerOf(targets) : undefined;
  if (conflict) {
    return c.json(
      {
        error: `${conflict.message} Aspetta che finisca, oppure toglila dal riquadro delle sessioni in basso a destra.`,
        work: { id: conflict.lease.id, agent: conflict.lease.agent, kind: conflict.lease.kind },
      },
      423,
    );
  }
  return next();
};
