import { beforeAll, describe, expect, it } from "vitest";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type JWTVerifyGetKey } from "jose";
import { createApp } from "../src/app";

const env = { SUPABASE_URL: "https://test.supabase.co" };
const iss = "https://test.supabase.co/auth/v1";
let keys: JWTVerifyGetKey, key: CryptoKey, otherKey: CryptoKey;
const token = (o: { key?: CryptoKey; aud?: string; iss?: string; exp?: string; role?: string } = {}) =>
  new SignJWT({ role: o.role ?? "authenticated" })
    .setProtectedHeader({ alg: "ES256", kid: "t" }).setSubject("user-1")
    .setIssuer(o.iss ?? iss).setAudience(o.aud ?? "authenticated").setExpirationTime(o.exp ?? "5m")
    .sign(o.key ?? key);
const share = async (t: string | null, body: unknown, idem: string | null = "idem-12345") =>
  createApp({ resolveKeys: () => keys }).request("/v1/shares", {
    method: "POST",
    headers: { ...(t && { Authorization: `Bearer ${t}` }), ...(idem && { "Idempotency-Key": idem }) },
    body: JSON.stringify(body),
  }, env);

beforeAll(async () => {
  const pair = await generateKeyPair("ES256");
  key = pair.privateKey;
  otherKey = (await generateKeyPair("ES256")).privateKey;
  keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), kid: "t", alg: "ES256" }] });
});

describe("health", () => {
  it("is public and reports a missing database honestly", async () => {
    const res = await createApp().request("/v1/health", {}, {});
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", version: "0.2.0", database: "not_configured" });
  });
});
describe("auth", () => {
  const ok = { sharedText: "hi" };
  it("rejects a missing token", async () => expect((await share(null, ok)).status).toBe(401));
  it("rejects garbage", async () => expect((await share("nope", ok)).status).toBe(401));
  it("rejects a token signed by another key", async () => expect((await share(await token({ key: otherKey }), ok)).status).toBe(401));
  it("rejects an expired token", async () => expect((await share(await token({ exp: "-1m" }), ok)).status).toBe(401));
  it("rejects a wrong audience", async () => expect((await share(await token({ aud: "other" }), ok)).status).toBe(401));
  it("rejects a wrong issuer", async () => expect((await share(await token({ iss: "https://evil.test" }), ok)).status).toBe(401));
  it("rejects a non-user role", async () => expect((await share(await token({ role: "anon" }), ok)).status).toBe(401));
});
describe("validation and errors", () => {
  it("requires Idempotency-Key", async () => expect((await share(await token(), { sharedText: "hi" }, null)).status).toBe(400));
  it("rejects an empty payload", async () => expect((await share(await token(), {})).status).toBe(400));
  it("returns 503 for a valid share when no database is configured", async () => {
    const res = await share(await token(), { sourceUrl: "https://www.youtube.com/shorts/abc" });
    expect(res.status).toBe(503);
  });
  it("returns 501 for media shares until uploads exist", async () => {
    const res = await share(await token(), { mediaAssetIds: ["3f2b8c1e-5d4a-4b6f-9c2e-1a7d8e9f0b1c"] });
    expect(res.status).toBe(501);
    expect(await res.json()).toMatchObject({ error: "not_implemented", requestId: expect.any(String) });
  });
});
