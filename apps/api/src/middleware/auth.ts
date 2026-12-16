import { createMiddleware } from "hono/factory";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import type { AppEnv } from "../env";
import { HttpError } from "../errors";

const cache = new Map<string, JWTVerifyGetKey>();
const remoteKeys = (issuer: string) => {
  let keys = cache.get(issuer);
  if (!keys) {
    keys = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));
    cache.set(issuer, keys);
  }
  return keys;
};

/** Verifies a Supabase access token against the project's JWKS (asymmetric signing keys). */
export function requireAuth(resolveKeys: (issuer: string) => JWTVerifyGetKey = remoteKeys) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const token = /^Bearer (\S+)$/i.exec(c.req.header("Authorization") ?? "")?.[1];
    if (!token) throw new HttpError(401, "unauthorized", "Missing bearer token");
    const base = c.env.SUPABASE_URL?.replace(/\/+$/, "");
    if (!base) throw new HttpError(503, "auth_not_configured", "Authentication is not configured");
    const issuer = `${base}/auth/v1`;
    try {
      const { payload } = await jwtVerify(token, resolveKeys(issuer), {
        issuer, audience: "authenticated", algorithms: ["ES256", "RS256"], requiredClaims: ["sub", "exp"],
      });
      if (payload.role !== "authenticated" || !payload.sub) throw new Error("wrong role");
      c.set("userId", payload.sub);
    } catch {
      throw new HttpError(401, "unauthorized", "Invalid or expired token");
    }
    await next();
  });
}
