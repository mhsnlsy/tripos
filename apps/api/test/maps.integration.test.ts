// Two people and a stranger on a shared map: the real API against the real database functions, as signed-in users.
// Runs when TEST_DATABASE_URL is set (see database/tests/run-api.sh).
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type JWTVerifyGetKey } from "jose";
import { createApp } from "../src/app";
import { HttpError } from "../src/errors";
import type { Rpc } from "../src/repositories/rpc";

declare const process: { env: Record<string, string | undefined> };
const url = process.env.TEST_DATABASE_URL;
const A = "00000000-0000-4000-8000-0000000000a1", B = "00000000-0000-4000-8000-0000000000b1", C = "00000000-0000-4000-8000-0000000000c1";
const PLACE = { provider: "osm", category: "cafe", address: null, city: "Istanbul", country: "Türkiye", latitude: 41.02, longitude: 28.97 };
interface MapOut { title: string; owner: boolean; invite: string | null; members: { id: string; name: string; me: boolean }[]; places: { id: string; name: string; addedBy: string | null; visitedBy: string | null }[] }

describe.runIf(url)("shared maps against PostgreSQL", () => {
  const env = { SUPABASE_URL: "https://test.supabase.co" };
  let keys: JWTVerifyGetKey, key: CryptoKey, sql: postgres.Sql;
  /** What Supabase's Data API does: run the function as the caller's role, with their id in the claims. */
  const rpc = (token: string | null): Rpc => async <T>(fn: string, args: Record<string, unknown> = {}) => {
    const sub = token ? (JSON.parse(atob(token.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/"))) as { sub: string }).sub : "";
    try {
      return await sql.begin(async (tx) => {
        await tx.unsafe(`set local role ${token ? "authenticated" : "anon"}`);
        await tx`select set_config('request.jwt.claim.sub', ${sub}, true)`;
        const names = Object.keys(args);
        const casts: Record<string, string> = { p_place: fn === "save_place" ? "jsonb" : "uuid", p_places: "uuid[]" };
        const values = names.map((n) => (casts[n] === "jsonb" ? JSON.stringify(args[n]) : args[n])) as postgres.ParameterOrJSON<never>[];
        const list = names.map((n, i) => `${n} => $${i + 1}${casts[n] === "jsonb" ? "::text::jsonb" : casts[n] ? `::${casts[n]}` : ""}`).join(", ");
        const [row] = await tx.unsafe(`select public.${fn}(${list}) as r`, values);
        return row!.r as T;
      }) as T;
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "P0002") throw new HttpError(404, "not_found", "Not found");
      if (code === "22023") throw new HttpError(400, "invalid_request", "That request isn't valid");
      throw e;
    }
  };
  const bearer = async (sub: string) =>
    "Bearer " + (await new SignJWT({ role: "authenticated" }).setProtectedHeader({ alg: "ES256", kid: "t" })
      .setSubject(sub).setIssuer("https://test.supabase.co/auth/v1").setAudience("authenticated").setExpirationTime("5m").sign(key));
  const call = async <T = unknown>(who: string | null, method: string, path: string, body?: unknown) => {
    const res = await createApp({ resolveKeys: () => keys, rpc }).request(`/v1${path}`, {
      method, headers: { "Content-Type": "application/json", ...(who && { Authorization: await bearer(who) }) }, body: body === undefined ? undefined : JSON.stringify(body),
    }, env);
    const text = await res.text();
    return { status: res.status, data: (text ? JSON.parse(text) : null) as T };
  };
  const save = async (who: string, name: string) =>
    (await call<{ placeId: string }>(who, "POST", "/places", { place: { ...PLACE, providerPlaceId: `n/${name}`, name } })).data.placeId;

  beforeAll(async () => {
    const pair = await generateKeyPair("ES256");
    key = pair.privateKey;
    keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), kid: "t", alg: "ES256" }] });
    sql = postgres(url!);
    await sql`insert into auth.users(id) values (${A}), (${B}), (${C}) on conflict do nothing`;
  });
  afterAll(async () => { await sql?.end(); });

  it("goes from an invite to a map two people use, closed to everyone else", async () => {
    const made = await call<{ id: string }>(A, "POST", "/maps", { title: "Bizim harita", name: "Ali" });
    expect(made.status).toBe(201);
    const id = made.data.id;
    const shared = await save(A, "Ortak"), hidden = await save(A, "Gizli");
    expect((await call(A, "POST", `/maps/${id}/places`, { placeIds: [shared] })).data).toEqual({ added: 1 });
    const token = (await call<{ token: string }>(A, "PUT", `/maps/${id}/invite`, { enabled: true })).data.token;

    // Before joining, and for a stranger, every route answers as if the map didn't exist.
    const shut = async (who: string) => {
      const pin = (await sql`select id from public.shared_map_places where map_id = ${id} limit 1`)[0]!.id as string;
      for (const [m, p, b] of [
        ["GET", "", undefined], ["PATCH", "", { title: "x" }], ["PUT", "/invite", { enabled: true }], ["PUT", "/invite", { enabled: false }], ["POST", "/leave", {}],
        ["POST", "/places", { placeIds: [shared] }], ["PATCH", `/places/${pin}`, { visited: true }], ["DELETE", `/places/${pin}`, undefined],
      ] as const) expect([m, p, (await call(who, m, `/maps/${id}${p}`, b)).status]).toEqual([m, p, 404]);
      expect((await call<{ items: unknown[] }>(who, "GET", "/maps")).data.items).toEqual([]);
    };
    await shut(B);
    expect((await call(null, "GET", `/maps/${id}`)).status).toBe(401);
    expect((await call(null, "GET", `/map-invites/${token}`)).data).toEqual({ title: "Bizim harita", from: "Ali" });

    expect((await call(B, "POST", "/maps/join", { token, name: "Ayşe" })).data).toEqual({ id });
    expect((await call(C, "POST", "/maps/join", { token, name: "Can" })).status).toBe(404);
    expect((await call(null, "GET", `/map-invites/${token}`)).status).toBe(404);
    await shut(C);

    // Ayşe sees the one shared place and nothing else of Ali's; her own stays hers until she adds it.
    const hers = await save(B, "Ayşe’nin yeri");
    await save(B, "Ayşe’nin gizlisi");
    let map = (await call<MapOut>(B, "GET", `/maps/${id}`)).data;
    expect(map.places.map((p) => p.name)).toEqual(["Ortak"]);
    expect(map).toMatchObject({ owner: false, invite: null });
    expect((await call(B, "GET", `/places/${shared}`)).status).toBe(404);
    expect((await call(B, "POST", `/maps/${id}/places`, { placeIds: [hidden] })).status).toBe(404);
    expect((await call(B, "POST", `/maps/${id}/places`, { placeIds: [hers] })).data).toEqual({ added: 1 });
    expect((await call(B, "PATCH", `/maps/${id}/places/${map.places[0]!.id}`, { visited: true })).status).toBe(204);

    map = (await call<MapOut>(A, "GET", `/maps/${id}`)).data;
    const ayse = map.members.find((m) => !m.me)!;
    expect(map.places.map((p) => [p.name, p.addedBy === ayse.id, p.visitedBy === ayse.id]).sort()).toEqual([["Ayşe’nin yeri", true, false], ["Ortak", false, true]]);
    expect((await call(A, "PUT", `/maps/${id}/invite`, { enabled: true })).status).toBe(400);

    // Only the owner removes someone; then they are a stranger again and their place stays.
    expect((await call(B, "POST", `/maps/${id}/leave`, { memberId: map.members.find((m) => m.me)!.id })).status).toBe(404);
    expect((await call(A, "POST", `/maps/${id}/leave`, { memberId: ayse.id })).status).toBe(204);
    await shut(B);
    expect((await call<MapOut>(A, "GET", `/maps/${id}`)).data.places).toHaveLength(2);
  });
});
