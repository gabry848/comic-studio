/**
 * Prova il ponte per Claude Desktop: lancia scripts/claude-bridge.mjs via stdio
 * (come fa Claude), che avvia il server in background e lo collega con mcp-remote.
 *   COMIC_PORT=3738 IMAGE_ENGINE=mock npx tsx test/bridge.test.ts
 */
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const transport = new StdioClientTransport({
  command: process.execPath,
  args: ["scripts/claude-bridge.mjs"],
  env: { ...process.env } as Record<string, string>,
  stderr: "inherit",
});
const client = new Client({ name: "fake-claude-desktop", version: "1.0.0" });
await client.connect(transport);
const tools = await client.listTools();
console.log("tool:", tools.tools.length);
const viewTool = tools.tools.find((t) => t.name === "show_storyboard");
const uri = (viewTool?._meta as { ui?: { resourceUri?: string } } | undefined)?.ui?.resourceUri;
console.log("risorsa widget:", uri);
const res = await client.readResource({ uri: uri! });
const html = (res.contents[0] as { text?: string }).text ?? "";
console.log("HTML widget:", html.length, "caratteri, mime", res.contents[0]?.mimeType, "| _meta.ui:", JSON.stringify((res.contents[0] as { _meta?: unknown })._meta).slice(0, 200));
const st = (await client.callTool({ name: "studio_status", arguments: { checkEngines: false } })) as { content: { text: string }[] };
console.log(st.content[0]!.text.split("\n").slice(0, 3).join(" "));
await client.close();
const ok = tools.tools.length >= 30 && html.length > 1000;
console.log(ok ? "PONTE OK" : "PONTE KO");
process.exit(ok ? 0 : 1);
