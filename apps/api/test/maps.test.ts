import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";

const env = { SUPABASE_URL: "https://test.supabase.co" };
const good = "AbCdEfGhIjKlMnOpQrStUvWx";

describe("shared map invites", () => {
  const calls: { token: string | null; fn: string }[] = [];
  const app = createApp({ rpc: (token) => async <T>(fn: string, args?: Record<string, unknown>) => { calls.push({ token, fn }); return (args?.p_token === good ? { title: "Bizim harita", from: "Ali" } : null) as T; } });
  it("shows who is asking without an account, uncached", async () => {
    const res = await app.request(`/v1/map-invites/${good}`, {}, env);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ title: "Bizim harita", from: "Ali" });
    expect(calls).toEqual([{ token: null, fn: "peek_map_invite" }]);
  });
  it("404s for a used invite and never looks up a malformed one", async () => {
    calls.length = 0;
    expect((await app.request(`/v1/map-invites/${good.replace("A", "B")}`, {}, env)).status).toBe(404);
    expect((await app.request("/v1/map-invites/short", {}, env)).status).toBe(404);
    expect(calls).toHaveLength(1);
  });
  it("needs a sign-in for everything else", async () => {
    calls.length = 0;
    for (const [method, path] of [["GET", "/maps"], ["POST", "/maps"], ["POST", "/maps/join"], ["GET", "/maps/6f1c2b8e-0d9a-4c51-9a7e-3b2f1d0c4e5a"]] as const)
      expect((await app.request(`/v1${path}`, { method, body: method === "POST" ? "{}" : undefined }, env)).status).toBe(401);
    expect(calls).toEqual([]);
  });
});
