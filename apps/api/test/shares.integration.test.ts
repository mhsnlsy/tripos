// Runs against a real database when TEST_DATABASE_URL is set (see database/tests/run-api.sh).
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type JWTVerifyGetKey } from "jose";
import { createApp } from "../src/app";

declare const process: { env: Record<string, string | undefined> };
const url = process.env.TEST_DATABASE_URL;
const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";

describe.runIf(url)("shares against PostgreSQL", () => {
  const env = { SUPABASE_URL: "https://test.supabase.co", DATABASE_URL: url };
  let keys: JWTVerifyGetKey, key: CryptoKey, sql: postgres.Sql;
  const bearer = async (sub: string) =>
    "Bearer " + (await new SignJWT({ role: "authenticated" }).setProtectedHeader({ alg: "ES256", kid: "t" })
      .setSubject(sub).setIssuer("https://test.supabase.co/auth/v1").setAudience("authenticated").setExpirationTime("5m").sign(key));
  const post = async (user: string, idem: string, body: unknown) =>
    createApp({ resolveKeys: () => keys }).request("/v1/shares", {
      method: "POST", headers: { Authorization: await bearer(user), "Idempotency-Key": idem }, body: JSON.stringify(body),
    }, env);
  const get = async (user: string, id: string) =>
    createApp({ resolveKeys: () => keys }).request(`/v1/analyses/${id}`, { headers: { Authorization: await bearer(user) } }, env);
  const id = async (res: Response) => ((await res.json()) as { analysisId: string }).analysisId;

  beforeAll(async () => {
    const pair = await generateKeyPair("ES256");
    key = pair.privateKey;
    keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), kid: "t", alg: "ES256" }] });
    sql = postgres(url!);
    await sql`insert into auth.users(id) values (${A}), (${B}) on conflict do nothing`;
  });
  afterAll(async () => { await sql?.end(); });

  const body = { sourceUrl: "https://www.tiktok.com/@a/video/1" };
  it("stores a share and a received job", async () => {
    const res = await post(A, "key-first-1", body);
    expect(res.status).toBe(202);
    const status = await get(A, await id(res));
    expect(status.status).toBe(200);
    expect(await status.json()).toMatchObject({ status: "received" });
  });
  it("returns the same job for a retry", async () => {
    expect(await id(await post(A, "key-first-1", body))).toBe(await id(await post(A, "key-first-1", body)));
  });
  it("rejects the same key with different content", async () => {
    expect((await post(A, "key-first-1", { sharedText: "something else" })).status).toBe(409);
  });
  it("creates one job for concurrent retries", async () => {
    const ids = await Promise.all(Array.from({ length: 8 }, async () => id(await post(A, "key-parallel", body))));
    expect(new Set(ids).size).toBe(1);
  });
  it("stores one source row for the same link with different tracking parameters", async () => {
    await post(A, "key-track-1", { sourceUrl: "https://www.tiktok.com/@a/video/1?utm_source=copy" });
    const [row] = await sql`select count(*)::int as n from public.sources where user_id = ${A}`;
    expect(row!.n).toBe(1);
  });
  it("keeps users' idempotency keys separate", async () => {
    expect((await post(B, "key-first-1", { sharedText: "B's share" })).status).toBe(202);
  });
  it("hides another user's analysis", async () => {
    const mine = await id(await post(A, "key-private", body));
    expect((await get(B, mine)).status).toBe(404);
  });
  it("404s on a malformed id", async () => {
    expect((await get(A, "not-a-uuid")).status).toBe(404);
  });
});
