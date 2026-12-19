import { HttpError } from "../errors";

export type Rpc = <T = unknown>(fn: string, args?: Record<string, unknown>) => Promise<T>;

/** Calls a database function through Supabase's Data API as the signed-in user, or anonymously when no token is given. */
export function supabaseRpc(url: string, publishableKey: string, accessToken: string | null): Rpc {
  return async <T>(fn: string, args: Record<string, unknown> = {}) => {
    const res = await fetch(`${url.replace(/\/+$/, "")}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: { apikey: publishableKey, ...(accessToken && { Authorization: `Bearer ${accessToken}` }), "Content-Type": "application/json" },
      body: JSON.stringify(args),
    });
    const body = await res.text();
    if (res.ok) return (body ? JSON.parse(body) : null) as T;
    let code = "";
    try { code = (JSON.parse(body) as { code?: string }).code ?? ""; } catch { /* not JSON */ }
    if (code === "P0002") throw new HttpError(404, "not_found", "Not found");
    if (code === "23505") throw new HttpError(409, "conflict", "That place is already planned for that day");
    if (code === "22023" || code === "23514" || code === "22P02") throw new HttpError(400, "invalid_request", "That request isn't valid");
    throw new Error(`rpc ${fn} failed: ${res.status} ${body.slice(0, 300)}`);
  };
}

export type Insert = (table: string, row: Record<string, unknown>) => Promise<void>;

/** Adds a row to a table through Supabase's Data API as the signed-in user, so row-level security decides. */
export function supabaseInsert(url: string, publishableKey: string, accessToken: string): Insert {
  return async (table, row) => {
    const res = await fetch(`${url.replace(/\/+$/, "")}/rest/v1/${table}`, {
      method: "POST",
      headers: { apikey: publishableKey, Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify(row),
    });
    if (res.ok) return;
    const body = await res.text();
    let code = "";
    try { code = (JSON.parse(body) as { code?: string }).code ?? ""; } catch { /* not JSON */ }
    if (code === "23505") throw new HttpError(409, "conflict", "That place is already in this collection");
    if (code === "42501" || code === "23503") throw new HttpError(404, "not_found", "Not found");
    if (code === "22P02") throw new HttpError(400, "invalid_request", "That request isn't valid");
    throw new Error(`insert ${table} failed: ${res.status} ${body.slice(0, 300)}`);
  };
}
