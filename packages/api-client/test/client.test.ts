import { expect, it } from "vitest";
import { ApiError, createTripOSClient } from "../src";
const make = (res: Response, token: string | null, seen: Request[] = []) =>
  createTripOSClient({ baseUrl: "http://test.local/v1", getAccessToken: () => token,
    fetch: async (req) => { seen.push(req); return res; } });
it("attaches the bearer token", async () => {
  const seen: Request[] = [];
  await make(Response.json({ items: [] }), "abc", seen).GET("/collections");
  expect(seen[0]?.headers.get("Authorization")).toBe("Bearer abc");
});
it("sends no header when signed out", async () => {
  const seen: Request[] = [];
  await make(Response.json({ items: [] }), null, seen).GET("/collections");
  expect(seen[0]?.headers.has("Authorization")).toBe(false);
});
it("turns standard error bodies into ApiError", async () => {
  const res = Response.json({ error: "unauthorized", message: "nope", requestId: "r1" }, { status: 401 });
  await expect(make(res, null).GET("/trips")).rejects.toMatchObject(new ApiError(401, "unauthorized", "nope", "r1"));
});
it("handles non-JSON errors", async () => {
  await expect(make(new Response("<html>", { status: 502 }), null).GET("/trips")).rejects.toMatchObject({ status: 502, code: "unknown_error" });
});
