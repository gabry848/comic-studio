/**
 * Test end-to-end via MCP: percorre l'intero flusso del regista contro un
 * server in esecuzione. Uso:
 *   MCP_URL=http://127.0.0.1:3111/mcp npx tsx test/e2e.ts
 * Con il motore mock è gratuito; con openai spende budget reale.
 */
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const url = process.env.MCP_URL ?? "http://127.0.0.1:3737/mcp";
const client = new Client({ name: "comic-e2e", version: "1.0.0" });
await client.connect(new StreamableHTTPClientTransport(new URL(url)));

type Result = { content?: { type: string; text?: string; data?: string }[]; isError?: boolean; structuredContent?: Record<string, unknown> };
let failures = 0;

async function call(name: string, args: Record<string, unknown> = {}, expectError = false): Promise<Result> {
  const r = (await client.callTool({ name, arguments: args })) as Result;
  const text = r.content?.find((c) => c.type === "text")?.text ?? "";
  const bad = expectError ? !r.isError : !!r.isError;
  if (bad) failures++;
  console.log(`${bad ? "✗" : "✓"} ${name}${r.isError ? " [isError]" : ""}: ${text.split("\n")[0]!.slice(0, 140)}`);
  return r;
}
const text = (r: Result) => r.content?.find((c) => c.type === "text")?.text ?? "";
const assert = (cond: unknown, msg: string) => {
  if (!cond) {
    failures++;
    console.log(`✗ ASSERT: ${msg}`);
  } else console.log(`✓ ${msg}`);
};

// 0. stato
await call("studio_status", { checkEngines: false });
const brief = await call("role_brief", { role: "director" });
assert(text(brief).includes("GATE 1"), "role_brief director contiene il flusso");
await call("role_brief", { role: "panel-qa" });

// 1. storia + pitch
const created = await call("story_create", {
  request: "Una storia breve su un faro abbandonato che si riaccende",
  title: "Il faro",
  preferences: { style: "ligne claire", pages: 2, surprise: 2, autoGates: false },
});
const storyId = text(created).match(/storyId=([\w-]+)/)?.[1];
assert(storyId, `storyId ricevuto (${storyId})`);
if (!storyId) process.exit(1);

const pitchRes = await call("pitches_add", {
  storyId,
  pitches: [
    {
      title: "La luce di Lia",
      logline: "Una ragazza scopre che il faro si accende solo per lei.",
      premise: "Lia torna al paese dopo anni. Il faro abbandonato si accende ogni notte. Scopre che è il nonno, guardiano scomparso, che le manda un messaggio.",
      setting: "Paese di mare ligure, anni '80",
      genre: "mistero",
      tone: "malinconico",
      styleSuggestion: "ligne claire",
      cast: [{ name: "Lia", role: "protagonista", sketch: "20 anni, curiosa" }],
      twist: "Il messaggio è una mappa",
      author: "Soggettista A",
    },
    {
      title: "Il guardiano dei gabbiani",
      logline: "Un gabbiano racconta la notte in cui il faro tornò a vivere.",
      premise: "Dal punto di vista di un gabbiano.",
      setting: "Scogliera",
      cast: [],
      author: "Soggettista C",
    },
  ],
});
const pitchIds = [...text(pitchRes).matchAll(/pitch_[a-f0-9]{8}/g)].map((m) => m[0]);
assert(pitchIds.length === 2, "2 pitch salvati");
await call("pitches_review", {
  storyId,
  reviews: [
    { pitchId: pitchIds[0], scores: { originality: 6, coherence: 9, visual: 8, emotion: 8 }, total: 7.6, critique: "Solido.", rank: 1 },
    { pitchId: pitchIds[1], scores: { originality: 9, coherence: 6, visual: 7, emotion: 6 }, total: 7.1, critique: "Audace.", rank: 2 },
  ],
});
await call("pitches_review", { storyId, reviews: [{ pitchId: "pitch_nonexist", scores: { originality: 1, coherence: 1, visual: 1, emotion: 1 }, total: 1, critique: "x", rank: 3 }] }, true);
const sp = await call("show_pitches", { storyId });
assert(sp.structuredContent?.storyId === storyId, "show_pitches restituisce structuredContent per il widget");
await call("pitch_select", { storyId, pitchId: pitchIds[0], notes: "Aggiungi il gabbiano come comparsa" });

// 2. sceneggiatura
await call("story_update", {
  storyId,
  synopsis: "Tavola 1: Lia arriva. Tavola 2: il faro si accende.",
  style: { name: "Ligne claire", kind: "cartoon", basePrompt: "European ligne claire comic art, clean outlines, flat colors", palette: "warm sunset", avoid: "" },
});
const cast = await call("cast_upsert", {
  storyId,
  characters: [
    { name: "Lia", role: "protagonist", visual: "young woman, long curly brown hair, olive skin", outfit: "white linen shirt, blue jeans", personality: "curious" },
    { name: "Gabbiano", role: "extra", visual: "seagull" },
  ],
  locations: [{ name: "Porto", visual: "small Ligurian harbor with pastel houses" }, { name: "Faro", visual: "old white lighthouse on the rocks" }],
});
assert(text(cast).includes('"Lia": "lia"'), "id personaggio lia");
await call("design_generate", { storyId }, false);
await call("show_cast", { storyId });
await call("production_status", { storyId, waitSeconds: 30 });
const castState = JSON.parse(text(await call("story_get", { storyId, sections: ["cast"] })));
const lia = castState.characters.find((c: { id: string }) => c.id === "lia");
assert(lia.sheet.candidates.length === 2, `2 proposte per Lia (${lia.sheet.candidates.length})`);
assert(castState.characters.find((c: { id: string }) => c.id === "gabbiano").sheet.candidates.length === 0, "nessuna model sheet per la comparsa");
await call("design_approve", { storyId, kind: "character", id: "lia", imageId: lia.sheet.candidates[1] });
for (const l of castState.locations) await call("design_approve", { storyId, kind: "location", id: l.id, imageId: l.image.candidates[0] });
await call("design_approve", { storyId, kind: "character", id: "lia", imageId: "img_nope" }, true);

const script = await call("script_save", {
  storyId,
  pages: [
    {
      panels: [
        { size: "wide", shot: "wide establishing shot", description: "Lia walks along the harbor at sunset carrying a suitcase", characters: [{ characterId: "lia", action: "walking", expression: "nostalgic", position: "left" }], locationId: "porto", freeSpace: "top-right", balloons: [{ type: "caption", text: "Camogli, estate 1987." }, { type: "speech", speakerId: "lia", text: "Vent'anni... e sembra tutto uguale.", anchor: "top-right" }] },
        { size: "normal", shot: "medium shot", description: "Lia stops and looks up", characters: [{ characterId: "lia", expression: "surprised", position: "center" }], locationId: "porto", balloons: [{ type: "thought", speakerId: "lia", text: "Il faro?" }] },
        { size: "normal", shot: "close-up", description: "A seagull lands on a bollard", characters: [{ characterId: "gabbiano" }], locationId: "porto", balloons: [{ type: "sfx", text: "SKRAA!" }] },
      ],
    },
    {
      templateId: "splash",
      panels: [
        { size: "splash", shot: "low-angle wide shot", description: "The abandoned lighthouse lights up against the night sky, Lia tiny in the foreground", characters: [{ characterId: "lia", position: "foreground", expression: "awed" }], locationId: "faro", freeSpace: "top", balloons: [{ type: "shout", speakerId: "lia", text: "Si è acceso!" }] },
      ],
    },
  ],
});
assert(text(script).includes("splash"), "script_save impagina e rispetta il template splash");
await call("script_save", { storyId, pages: [{ templateId: "grid-4", panels: [{ description: "x" }] }], mode: "append" }, true);
await call("layout_templates", { panels: 3 });

// 3. thumbnail + storyboard
await call("thumbnails_generate", { storyId });
await call("production_status", { storyId, waitSeconds: 30 });
const sb = await call("show_storyboard", { storyId });
assert(sb.structuredContent?.summary, "show_storyboard ok");

// 4. produzione + QA
await call("production_start", { storyId });
const st = await call("production_status", { storyId, waitSeconds: 60 });
const prod = JSON.parse(text(st).split("\n").slice(1).join("\n"));
assert(prod.review === 4, `4 vignette da rivedere dopo la produzione (${prod.review})`);
const scriptState = JSON.parse(text(await call("story_get", { storyId, sections: ["script"] })));
const panels = scriptState.pages.flatMap((p: { panels: { id: string }[] }) => p.panels);
const img = await call("image_view", { storyId, panelId: panels[0].id, maxSide: 512 });
assert(img.content?.some((c) => c.type === "image" && (c.data?.length ?? 0) > 1000), "image_view restituisce un'immagine");
await call("panel_review", { storyId, panelId: panels[0].id, ok: true, notes: "ok" });
await call("panel_review", { storyId, panelId: panels[1].id, ok: false, notes: "espressione sbagliata", fix: "Lia looks surprised, mouth open" });
await call("production_status", { storyId, waitSeconds: 30 });
await call("panel_review", { storyId, panelId: panels[1].id, ok: true, notes: "ok ora" });
await call("panel_review", { storyId, panelId: panels[2].id, ok: true, notes: "ok" });
await call("panel_review", { storyId, panelId: panels[3].id, ok: true, notes: "ok" });
const after = JSON.parse(text(await call("story_get", { storyId, sections: ["script"] })));
const p1 = after.pages[0].panels[1];
assert(p1.versions === 2 && p1.status === "approved", `vignetta corretta ha 2 versioni ed è approvata (${p1.versions}, ${p1.status})`);
await call("panel_update", { storyId, panelId: panels[1].id, balloons: [{ type: "speech", speakerId: "lia", text: "Il faro... si muove qualcosa lassù!", anchor: "top-left" }] });

// 5. tavola intera sperimentale (motore corrente) + render + export
await call("page_sheet_generate", { storyId, page: 2, lettering: "none", quality: "low" });
await call("production_status", { storyId, waitSeconds: 30 });
await call("page_sheet_use", { storyId, page: 2, useSheet: false });
await call("pages_render", { storyId });
const pageImg = await call("image_view", { storyId, page: 1, maxSide: 800 });
assert(pageImg.content?.some((c) => c.type === "image"), "tavola 1 renderizzata visibile");
const reader = await call("show_reader", { storyId });
assert(String(reader.structuredContent?.summary).includes("2/2"), "lettore: 2 tavole composte");
const pdf = await call("story_export", { storyId, format: "pdf" });
assert(text(pdf).includes(".pdf"), "PDF esportato");
await call("story_export", { storyId, format: "cbz" });
const snap = await call("ui_snapshot", { storyId });
assert((snap.structuredContent?.story as { pages: unknown[] }).pages.length === 2, "ui_snapshot per i widget");
const uiImg = await call("ui_image", { storyId, file: "pages/1/page.png", maxSide: 256 });
assert(String(uiImg.structuredContent?.dataUrl).startsWith("data:image/jpeg;base64,"), "ui_image data URL");
await call("ui_image", { storyId, file: "../../../etc/passwd" }, true);
await call("budget_status");
await call("story_get", { storyId: "nope_000000" }, true);

console.log(`\nSTORY ${storyId}\n${failures === 0 ? "TUTTO OK" : `${failures} PROBLEMI`}`);
await client.close();
process.exit(failures ? 1 : 0);
