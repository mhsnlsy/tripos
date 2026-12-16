import { Hono } from "hono";
import type { JWTVerifyGetKey } from "jose";
import { createShareSchema, idempotencyKeySchema } from "@tripos/validation";
import type { Health } from "@tripos/shared-types";
import type { AppEnv } from "./env";
import { HttpError, errorResponse } from "./errors";
import { requireAuth } from "./middleware/auth";
import { checkDatabase } from "./repositories/health";

export function createApp(deps: { resolveKeys?: (issuer: string) => JWTVerifyGetKey } = {}) {
  const app = new Hono<AppEnv>().basePath("/v1");

  app.use(async (c, next) => {
    c.set("requestId", crypto.randomUUID());
    await next();
  });

  app.get("/health", async (c) => {
    const database = await checkDatabase(c.env.DATABASE_URL);
    return c.json<Health>({ status: database === "unreachable" ? "degraded" : "ok", version: "0.1.0", database });
  });

  app.use("*", requireAuth(deps.resolveKeys));

  // Sprint 01: the contract is validated, persistence and queueing arrive in a later sprint.
  app.post("/shares", async (c) => {
    if (!idempotencyKeySchema.safeParse(c.req.header("Idempotency-Key")).success)
      throw new HttpError(400, "invalid_request", "Idempotency-Key header must be 8-128 characters");
    const body = await c.req.json().catch(() => {
      throw new HttpError(400, "invalid_request", "Body must be valid JSON");
    });
    const parsed = createShareSchema.safeParse(body);
    if (!parsed.success)
      throw new HttpError(400, "invalid_request", parsed.error.issues.map((i) => i.message).join("; "));
    throw new HttpError(501, "not_implemented", "Share intake is not implemented yet");
  });

  app.notFound((c) => errorResponse(c, 404, "not_found", "Route not found"));
  app.onError((err, c) => {
    if (err instanceof HttpError) return errorResponse(c, err.status, err.code, err.message);
    console.error(c.get("requestId"), err);
    return errorResponse(c, 500, "internal_error", "Unexpected error");
  });
  return app;
}
