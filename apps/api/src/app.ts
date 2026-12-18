import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import type { JWTVerifyGetKey } from "jose";
import { createShareSchema, idempotencyKeySchema } from "@tripos/validation";
import type { Health } from "@tripos/shared-types";
import type { AppEnv } from "./env";
import { HttpError, errorResponse } from "./errors";
import { requireAuth } from "./middleware/auth";
import { checkDatabase } from "./repositories/health";
import { postgresShares, type ShareRepository } from "./repositories/shares";
import { supabaseShares } from "./repositories/shares-supabase";
import { mountPublicRoutes, mountRoutes, type RouteDeps } from "./routes";
import { detectPlatform, normalizeUrl, sourceHash } from "./services/source";

export function createApp(
  deps: { resolveKeys?: (issuer: string) => JWTVerifyGetKey } & RouteDeps = {},
) {
  const shares = (c: Context<AppEnv>): ShareRepository => {
    const { DATABASE_URL, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = c.env;
    if (DATABASE_URL) return postgresShares(DATABASE_URL);
    const token = c.req.header("Authorization")?.replace(/^Bearer\s+/i, "");
    if (SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY && token) return supabaseShares(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, token);
    throw new HttpError(503, "database_not_configured", "Database is not configured");
  };
  const app = new Hono<AppEnv>().basePath("/v1");

  app.use(async (c, next) => {
    c.set("requestId", crypto.randomUUID());
    await next();
  });

  app.use(async (c, next) =>
    cors({
      origin: c.env.WEB_BASE_URL ?? "http://localhost:3000",
      allowHeaders: ["Authorization", "Content-Type", "Idempotency-Key"],
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    })(c, next),
  );

  app.get("/health", async (c) => {
    const database = await checkDatabase(c.env.DATABASE_URL);
    return c.json<Health>({ status: database === "unreachable" ? "degraded" : "ok", version: "0.2.0", database });
  });

  mountPublicRoutes(app, deps);

  app.use("*", requireAuth(deps.resolveKeys));

  app.post("/shares", async (c) => {
    const key = idempotencyKeySchema.safeParse(c.req.header("Idempotency-Key"));
    if (!key.success) throw new HttpError(400, "invalid_request", "Idempotency-Key header must be 8-128 characters");
    const body = await c.req.json().catch(() => {
      throw new HttpError(400, "invalid_request", "Body must be valid JSON");
    });
    const parsed = createShareSchema.safeParse(body);
    if (!parsed.success)
      throw new HttpError(400, "invalid_request", parsed.error.issues.map((i) => i.message).join("; "));
    if (parsed.data.mediaAssetIds?.length)
      throw new HttpError(501, "not_implemented", "Media shares are not implemented yet");

    const sourceUrl = parsed.data.sourceUrl ?? null;
    const normalizedUrl = sourceUrl ? normalizeUrl(sourceUrl) : null;
    const sharedText = parsed.data.sharedText?.trim() || null;
    const result = await shares(c).create({
      userId: c.get("userId"),
      idempotencyKey: key.data,
      sourceUrl,
      normalizedUrl,
      sharedText,
      readNotes: parsed.data.readNotes?.trim().slice(0, 2000) || null,
      platform: sourceUrl ? detectPlatform(sourceUrl) : (parsed.data.platform ?? "other"),
      sourceHash: await sourceHash(normalizedUrl, sharedText),
    });
    if (result.kind === "conflict")
      throw new HttpError(409, "idempotency_conflict", "This Idempotency-Key was already used for different content");
    return c.json(result.analysis, 202);
  });

  mountRoutes(app, deps);

  app.get("/analyses/:id", async (c) => {
    const id = z.uuid().safeParse(c.req.param("id"));
    if (!id.success) throw new HttpError(404, "not_found", "Analysis not found");
    const status = await shares(c).getStatus(c.get("userId"), id.data);
    if (!status) throw new HttpError(404, "not_found", "Analysis not found");
    return c.json(status);
  });

  app.notFound((c) => errorResponse(c, 404, "not_found", "Route not found"));
  app.onError((err, c) => {
    if (err instanceof HttpError) return errorResponse(c, err.status, err.code, err.message);
    console.error(c.get("requestId"), err);
    return errorResponse(c, 500, "internal_error", "Unexpected error");
  });
  return app;
}
