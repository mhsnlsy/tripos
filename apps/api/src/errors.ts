import type { Context } from "hono";
import type { AppEnv } from "./env";
export class HttpError extends Error {
  constructor(readonly status: 400 | 401 | 404 | 409 | 413 | 415 | 429 | 501 | 502 | 503, readonly code: string, message: string) {
    super(message);
  }
}
export function errorResponse(c: Context<AppEnv>, status: 400 | 401 | 404 | 409 | 413 | 415 | 429 | 500 | 501 | 502 | 503, code: string, message: string) {
  return c.json({ error: code, message, requestId: c.get("requestId") }, status);
}
