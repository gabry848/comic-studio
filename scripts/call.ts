/**
 * Chiama un tool del server da terminale (utile per debug):
 *   npx tsx scripts/call.ts <tool> '<json args>'
 * MCP_URL di default: http://127.0.0.1:3737/mcp
 */
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const [name, json = "{}"] = process.argv.slice(2);
if (!name) {
  console.error("uso: npx tsx scripts/call.ts <tool> '<json args>'");
  process.exit(2);
}
const client = new Client({ name: "comic-cli", version: "1.0.0" });
await client.connect(new StreamableHTTPClientTransport(new URL(process.env.MCP_URL ?? "http://127.0.0.1:3737/mcp")));
const r = (await client.callTool({ name, arguments: JSON.parse(json) })) as {
  isError?: boolean;
  content?: { type: string; text?: string; data?: string }[];
};
for (const c of r.content ?? []) {
  if (c.type === "text") console.log(c.text);
  else console.log(`[${c.type} ${c.data?.length ?? 0} byte base64]`);
}
await client.close();
process.exit(r.isError ? 1 : 0);
