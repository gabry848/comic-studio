import type { Context } from "hono";
import { z } from "./core.js";

/** Utilità per le rotte: corpo JSON validato con zod. */

export async function body<T extends z.ZodType>(c: Context, schema: T): Promise<z.infer<T>> {
  const raw = await c.req.json().catch(() => ({}));
  const r = schema.safeParse(raw);
  if (!r.success) throw new HttpError(400, z.prettifyError(r.error));
  return r.data;
}

export class HttpError extends Error {
  constructor(
    readonly status: 400 | 404 | 409 | 500,
    message: string,
  ) {
    super(message);
  }
}

/** Gli errori del core sono messaggi per l'utente: "non trovat*" diventa 404, il resto 400. */
export function errorStatus(e: Error): 400 | 404 | 409 | 500 {
  if (e instanceof HttpError) return e.status;
  if (/non trovat|not found/i.test(e.message)) return 404;
  return 400;
}
