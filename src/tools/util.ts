import type { CallToolResult } from "mcp-use";

/** Helper per costruire risultati MCP coerenti. */

export function ok(text: string): CallToolResult {
  return { content: [{ type: "text", text }] };
}

export function okJson(summary: string, data: unknown): CallToolResult {
  return { content: [{ type: "text", text: `${summary}\n${JSON.stringify(data, null, 1)}` }] };
}

export function fail(text: string): CallToolResult & { isError: true } {
  return { isError: true, content: [{ type: "text", text }] };
}

/** Avvolge un handler: gli errori attesi diventano risultati isError leggibili dal modello. */
export function safe<A>(fn: (args: A) => Promise<CallToolResult>): (args: A) => Promise<CallToolResult> {
  return async (args: A) => {
    try {
      return await fn(args);
    } catch (e) {
      return fail(`Errore: ${(e as Error).message}`);
    }
  };
}
