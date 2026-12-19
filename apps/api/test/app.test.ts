import { beforeAll, describe, expect, it } from "vitest";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type JWTVerifyGetKey } from "jose";
import { createApp } from "../src/app";
import { HttpError } from "../src/errors";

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

describe("share links", () => {
  const good = "AbCdEfGhIjKlMnOpQrStUv_-";
  const calls: { token: string | null; fn: string; args: Record<string, unknown> | undefined }[] = [];
  const app = createApp({
    resolveKeys: () => keys,
    rpc: (t) => async <T>(fn: string, args?: Record<string, unknown>) => {
      calls.push({ token: t, fn, args });
      if (fn === "get_shared") return (args?.p_token === good ? { kind: "trip", title: "Istanbul", days: [] } : null) as T;
      if (fn === "set_share_link") return (args?.p_enabled ? good : null) as T;
      return null as T;
    },
  });
  it("opens a shared trip without an account, anonymously and uncached", async () => {
    calls.length = 0;
    const res = await app.request(`/v1/shared/${good}`, {}, env);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ kind: "trip", title: "Istanbul", days: [] });
    expect(calls).toEqual([{ token: null, fn: "get_shared", args: { p_token: good } }]);
  });
  it("returns 404 for a turned-off link and never queries a malformed one", async () => {
    calls.length = 0;
    expect((await app.request(`/v1/shared/${good.replace("A", "B")}`, {}, env)).status).toBe(404);
    expect((await app.request("/v1/shared/short", {}, env)).status).toBe(404);
    expect((await app.request(`/v1/shared/${good}'%20or%201=1`, {}, env)).status).toBe(404);
    expect(calls).toHaveLength(1);
  });
  it("needs the owner's sign-in to turn a link on", async () => {
    const id = "6f1c2b8e-0d9a-4c51-9a7e-3b2f1d0c4e5a";
    expect((await app.request(`/v1/trips/${id}/share`, { method: "PUT", body: JSON.stringify({ enabled: true }) }, env)).status).toBe(401);
    calls.length = 0;
    const res = await app.request(`/v1/trips/${id}/share`, {
      method: "PUT", headers: { Authorization: `Bearer ${await token()}` }, body: JSON.stringify({ enabled: true }),
    }, env);
    expect(await res.json()).toEqual({ token: good });
    expect(calls[0]).toMatchObject({ fn: "set_share_link", args: { p_trip: id, p_collection: null, p_enabled: true } });
    expect(calls[0]!.token).not.toBeNull();
    const off = await app.request(`/v1/collections/${id}/share`, {
      method: "PUT", headers: { Authorization: `Bearer ${await token()}` }, body: JSON.stringify({ enabled: false }),
    }, env);
    expect(await off.json()).toEqual({ token: null });
    expect(calls[1]).toMatchObject({ args: { p_trip: null, p_collection: id, p_enabled: false } });
  });
});

describe("video speech", () => {
  const calls: { fn: string; args: Record<string, unknown> | undefined }[] = [];
  let allowed = true;
  const heard: number[] = [];
  const app = createApp({
    resolveKeys: () => keys,
    rpc: () => async <T>(fn: string, args?: Record<string, unknown>) => { calls.push({ fn, args }); return allowed as T; },
    transcriber: { transcribe: async (a) => { heard.push(a.byteLength); return { text: "Then we climbed Galata Tower.", language: "en" }; } },
  });
  const send = async (bytes: number, headers: Record<string, string> = {}) =>
    app.request("/v1/media/transcribe", {
      method: "POST",
      headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "audio/mp4", ...headers },
      body: new Uint8Array(bytes),
    }, env);

  it("needs a sign-in", async () => {
    const res = await app.request("/v1/media/transcribe", { method: "POST", headers: { "Content-Type": "audio/mp4" }, body: new Uint8Array(5000) }, env);
    expect(res.status).toBe(401);
  });
  it("returns the transcript and counts the seconds against the daily allowance", async () => {
    calls.length = 0;
    const res = await send(64000, { "X-Audio-Seconds": "30" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ text: "Then we climbed Galata Tower.", language: "en" });
    expect(calls).toEqual([{ fn: "use_transcription", args: { p_seconds: 30 } }]);
  });
  it("counts at least what the size implies when the stated length is too short", async () => {
    calls.length = 0;
    await send(1_600_000, { "X-Audio-Seconds": "1" });
    expect(calls[0]!.args).toEqual({ p_seconds: 100 });
  });
  it("refuses other content, empty or overlong audio, and stops at the daily limit", async () => {
    heard.length = 0;
    expect((await send(5000, { "Content-Type": "video/mp4" })).status).toBe(415);
    expect((await send(100)).status).toBe(400);
    expect((await send(5000, { "X-Audio-Seconds": "900" })).status).toBe(413);
    allowed = false;
    expect((await send(5000)).status).toBe(429);
    allowed = true;
    expect(heard).toEqual([]);
  });
});

describe("place details", () => {
  const pid = "6f1c2b8e-0d9a-4c51-9a7e-3b2f1d0c4e5a";
  const calls: { fn: string; args: Record<string, unknown> | undefined }[] = [];
  const app = createApp({
    resolveKeys: () => keys,
    rpc: () => async <T>(fn: string, args?: Record<string, unknown>) => {
      calls.push({ fn, args });
      if (fn === "get_place") return (args?.p_id === pid ? { id: pid, name: "Çiya Sofrası", note: null, sources: [] } : null) as T;
      return null as T;
    },
  });
  const auth = async () => ({ Authorization: `Bearer ${await token()}` });
  it("returns the place, and 404 for one that isn't the caller's", async () => {
    const res = await app.request(`/v1/places/${pid}`, { headers: await auth() }, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ name: "Çiya Sofrası" });
    expect((await app.request("/v1/places/0c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f", { headers: await auth() }, env)).status).toBe(404);
  });
  it("still routes place search before a place id", async () => {
    calls.length = 0;
    const res = await app.request("/v1/places/search?q=a", { headers: await auth() }, env);
    expect(res.status).toBe(400);
    expect(calls).toHaveLength(0);
  });
  it("saves a note, and clears it when empty", async () => {
    calls.length = 0;
    expect((await app.request(`/v1/places/${pid}`, { method: "PATCH", headers: await auth(), body: JSON.stringify({ note: "Try the kebab" }) }, env)).status).toBe(204);
    expect((await app.request(`/v1/places/${pid}`, { method: "PATCH", headers: await auth(), body: JSON.stringify({ note: "" }) }, env)).status).toBe(204);
    expect(calls).toEqual([
      { fn: "edit_place_note", args: { p_id: pid, p_note: "Try the kebab" } },
      { fn: "edit_place_note", args: { p_id: pid, p_note: null } },
    ]);
    expect((await app.request(`/v1/places/${pid}`, { method: "PATCH", headers: await auth(), body: JSON.stringify({ note: "x".repeat(2001) }) }, env)).status).toBe(400);
  });
});

describe("daily itinerary", () => {
  const item = "6f1c2b8e-0d9a-4c51-9a7e-3b2f1d0c4e5a";
  const day = "0c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
  const calls: { fn: string; args: Record<string, unknown> | undefined }[] = [];
  const app = createApp({ resolveKeys: () => keys, rpc: () => async <T>(fn: string, args?: Record<string, unknown>) => { calls.push({ fn, args }); return null as T; } });
  const send = async (path: string, method: string, b: unknown) =>
    app.request(path, { method, headers: { Authorization: `Bearer ${await token()}` }, body: JSON.stringify(b) }, env);
  it("sets a stop's time and length, and moves it to another day", async () => {
    calls.length = 0;
    expect((await send(`/v1/trip-items/${item}/plan`, "PATCH", { startTime: "09:30", minutes: 90, dayId: day })).status).toBe(204);
    expect((await send(`/v1/trip-items/${item}/plan`, "PATCH", { startTime: null, minutes: null })).status).toBe(204);
    expect(calls).toEqual([
      { fn: "plan_trip_place", args: { p_item: item, p_start: "09:30", p_minutes: 90, p_day: day } },
      { fn: "plan_trip_place", args: { p_item: item, p_start: null, p_minutes: null, p_day: null } },
    ]);
  });
  it("rejects a time that isn't HH:MM and a length out of range", async () => {
    expect((await send(`/v1/trip-items/${item}/plan`, "PATCH", { startTime: "9:30pm", minutes: 60 })).status).toBe(400);
    expect((await send(`/v1/trip-items/${item}/plan`, "PATCH", { startTime: "24:00", minutes: 60 })).status).toBe(400);
    expect((await send(`/v1/trip-items/${item}/plan`, "PATCH", { startTime: null, minutes: 2 })).status).toBe(400);
  });
  it("saves a day's order", async () => {
    calls.length = 0;
    expect((await send(`/v1/trip-days/${day}/order`, "PUT", { itemIds: [item, day] })).status).toBe(204);
    expect(calls).toEqual([{ fn: "order_trip_day", args: { p_day: day, p_items: [item, day] } }]);
    expect((await send(`/v1/trip-days/${day}/order`, "PUT", { itemIds: ["nope"] })).status).toBe(400);
  });
});

describe("adding a saved place to a collection", () => {
  const collection = "0c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
  const place = "6f1c2b8e-0d9a-4c51-9a7e-3b2f1d0c4e5a";
  const rows: { table: string; row: Record<string, unknown> }[] = [];
  let already = false;
  const app = createApp({
    resolveKeys: () => keys,
    rpc: () => async <T>() => null as T,
    insert: () => async (table, row) => {
      if (already) throw new HttpError(409, "conflict", "already");
      rows.push({ table, row });
    },
  });
  const send = async (b: unknown) =>
    app.request(`/v1/collections/${collection}/places`, { method: "POST", headers: { Authorization: `Bearer ${await token()}` }, body: JSON.stringify(b) }, env);
  it("adds the place as the signed-in person", async () => {
    expect((await send({ placeId: place })).status).toBe(204);
    expect(rows).toEqual([{ table: "collection_places", row: { collection_id: collection, place_id: place } }]);
  });
  it("treats a place that is already there as done", async () => {
    already = true;
    expect((await send({ placeId: place })).status).toBe(204);
    already = false;
  });
  it("rejects a place id that isn't one", async () => {
    expect((await send({ placeId: "nope" })).status).toBe(400);
  });
});
