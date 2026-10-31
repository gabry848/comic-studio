import { z } from "zod";
import { CharacterInput, EngineEnum, LocationInput, QualityEnum } from "../schemas.js";
import { approveDesign, generateDesign, upsertCast } from "../services/cast.js";
import { server } from "../studio.js";
import { fail, ok, safe } from "./util.js";

export const castUpsert = server.tool(
  {
    name: "cast_upsert",
    title: "Crea/modifica cast e luoghi",
    description:
      "Crea o aggiorna personaggi e luoghi ricorrenti della Bibbia. Le comparse (role 'extra') non ricevono model sheet. Restituisce gli id da usare nella sceneggiatura.",
    inputSchema: z.object({
      storyId: z.string(),
      characters: z.array(CharacterInput).default([]),
      locations: z.array(LocationInput).default([]),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  safe(async ({ storyId, characters, locations }) => {
    const ids = await upsertCast(storyId, { characters, locations });
    return ok(`Cast aggiornato.\n${JSON.stringify(ids, null, 1)}`);
  }),
);

export const designGenerate = server.tool(
  {
    name: "design_generate",
    title: "Genera model sheet e luoghi",
    description:
      "Mette in coda la generazione delle model sheet dei personaggi (più varianti tra cui scegliere) e delle tavole dei luoghi. Risponde subito: controlla con show_cast o story_get(cast). Se non indichi id, genera tutto ciò che non ha ancora immagini (comparse escluse).",
    inputSchema: z.object({
      storyId: z.string(),
      characterIds: z.array(z.string()).optional(),
      locationIds: z.array(z.string()).optional(),
      variants: z.number().int().min(1).max(4).default(2).describe("Proposte per personaggio"),
      engine: EngineEnum.optional().describe("Motore: default da configurazione"),
      quality: QualityEnum.optional(),
      model: z.string().optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
  safe(async ({ storyId, ...opts }) => {
    const r = await generateDesign(storyId, opts);
    if (!r.queued.length) return ok("Niente da generare: tutti hanno già proposte. Passa characterIds/locationIds per rigenerare.");
    return ok(`In coda (${r.engine}, qualità ${r.quality}): ${r.queued.join(", ")}. Mostra show_cast per seguire l'avanzamento.`);
  }),
);

export const designApprove = server.tool(
  {
    name: "design_approve",
    title: "Approva model sheet o luogo",
    description:
      "Approva l'immagine scelta per un personaggio o un luogo: diventa il riferimento passato a ogni vignetta in cui compare.",
    inputSchema: z.object({
      storyId: z.string(),
      kind: z.enum(["character", "location"]),
      id: z.string(),
      imageId: z.string().describe("id della proposta (candidates)"),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  safe(async ({ storyId, kind, id, imageId }) => {
    const { name, remaining } = await approveDesign(storyId, kind, id, imageId);
    if (!name) return fail("Niente approvato");
    return ok(`Approvato ${name}. Da approvare ancora: ${remaining}.`);
  }),
);
