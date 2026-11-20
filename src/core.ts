/**
 * API pubblica del core di Comic Studio, senza dipendenze da MCP.
 * La usano i tool MCP (src/tools) e il servizio web (web/server).
 */

export { z } from "zod";

export * from "./schemas.js";
export * from "./store.js";
export * from "./jobs.js";
export * from "./budget.js";
export * from "./layout.js";
export * from "./snapshot.js";
export { outdatedDelta, outdatedOf, type Outdated, type OutdatedItem, type OutdatedKind, type OutdatedReason } from "./deps.js";
export { getConfig, loadEnvFiles, PROJECT_ROOT, type Config, type EngineId, type Quality } from "./config.js";
export { claimDataDir, releaseDataDir } from "./owner.js";
export { ENGINE_IDS, getEngine } from "./engines/index.js";
export { cachedPreview, figureFile, imageForModel, previewDataUrl, previewFile, saveImageVersion, SHEET_VIEWS, sheetViewFile, type SheetView } from "./images.js";
export { renderStory, stalePages } from "./render.js";
export { baseOutfitOf, mainOutfitFor, NARRATIVE_CARD_BASE, outfitImageFor, usableImage } from "./prompts.js";
export * from "./wardrobe.js";
export { exportCbz, exportPdf, renderCover } from "./export.js";

export * from "./services/stories.js";
export * from "./services/cast.js";
export * from "./services/script.js";
export * from "./services/production.js";
export * from "./services/finish.js";
export * from "./services/media.js";
export * from "./services/narrative.js";
export * from "./services/projects.js";
export * from "./services/covers.js";
export * from "./services/library.js";
export * from "./services/importer.js";
export * from "./services/bible.js";
export * from "./services/trash.js";
export * from "./services/outdated.js";
