import { afterEach, describe, expect, it, vi } from "vitest";
import { supabaseShares } from "../src/repositories/shares-supabase";

const repo = supabaseShares("https://db.test", "public-key", "user-token");
const respond = (body: unknown, status = 200) => {
  const mock = vi.fn().mockResolvedValue(Response.json(body, { status }));
  vi.stubGlobal("fetch", mock);
  return mock;
};
const share = { userId: "u1", idempotencyKey: "key-12345", sourceHash: "a".repeat(64), platform: "youtube" as const, sourceUrl: "https://youtu.be/x", normalizedUrl: "https://youtu.be/x", sharedText: null };

afterEach(() => vi.unstubAllGlobals());

describe("supabaseShares", () => {
  it("writes as the signed-in user and never sends a user id", async () => {
    const mock = respond({ kind: "created", id: "job-1" });
    expect(await repo.create(share)).toEqual({ kind: "created", analysis: { analysisId: "job-1", status: "received", reusedExistingJob: false } });
    const [url, init] = mock.mock.calls[0]!;
    expect(url).toBe("https://db.test/rest/v1/rpc/create_share");
    expect(init.headers.Authorization).toBe("Bearer user-token");
    expect(init.body).not.toContain("u1");
  });

  it("passes the phone's read notes along", async () => {
    const mock = respond({ kind: "created", id: "job-2" });
    await repo.create({ ...share, readNotes: "phone: PAGE_403" });
    expect(mock.mock.calls[1]![0]).toBe("https://db.test/rest/v1/rpc/note_share_read");
    expect(JSON.parse(mock.mock.calls[1]![1].body)).toEqual({ p_analysis: "job-2", p_notes: "phone: PAGE_403" });
  });

  it("maps conflicts", async () => {
    respond({ kind: "conflict" });
    expect(await repo.create(share)).toEqual({ kind: "conflict" });
  });

  it("scopes status reads to the owner", async () => {
    const mock = respond([]);
    expect(await repo.getStatus("u1", "job-1")).toBeNull();
    expect(mock.mock.calls[0]![0]).toContain("user_id=eq.u1");
  });

  it("throws on upstream failure", async () => {
    respond({ message: "nope" }, 500);
    await expect(repo.create(share)).rejects.toThrow("500");
  });
});
