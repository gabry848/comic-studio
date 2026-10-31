/**
 * Comic Studio — server MCP (mcp-use) per una redazione di fumetti con AI.
 * Il regista (Claude in chat) usa questi tool e delega ai sub-agent; i widget
 * in views/ mostrano soggetti, cast, storyboard/produzione e il lettore.
 */
import { server } from "./src/studio.js";

export * from "./src/tools/story.js";
export * from "./src/tools/design.js";
export * from "./src/tools/production.js";
export * from "./src/tools/finish.js";
export * from "./src/tools/views.js";

export default server;
