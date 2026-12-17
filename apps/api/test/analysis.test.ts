import { describe, expect, it, vi } from "vitest";
import { analyze } from "../src/services/analyze";
import { gatherContent, isSafeUrl, parseHtml } from "../src/services/content";
import { parsePlaces } from "../src/services/extract";
import { searchPlaces } from "../src/services/geocode";

const caption = "Sabah Forno Balat'ta kahvaltı, sonra Kariye Camii'ne yürüdük";
const found = [{ osm_type: "way", osm_id: 7, name: "Kariye Camii", category: "historic", type: "mosque", display_name: "Kariye Camii, Fatih", lat: "41.03", lon: "28.93", address: { city: "Istanbul", country: "Turkey" } }];

describe("parsePlaces", () => {
  it("keeps grounded places and drops invented ones", () => {
    const out = parsePlaces({ places: [
      { name: "Kariye Camii", category: "historic", evidence: "Kariye Camii'ne yürüdük", confidence: 0.9 },
      { name: "Hagia Sophia", category: "historic", evidence: "we loved Hagia Sophia", confidence: 1 },
    ] }, caption);
    expect(out.map((p) => p.name)).toEqual(["Kariye Camii"]);
  });
  it("reads JSON wrapped in a code fence and de-duplicates", () => {
    const raw = '```json\n{"places":[{"name":"Forno Balat","category":"cafe"},{"name":"forno balat"}]}\n```';
    expect(parsePlaces(raw, caption)).toHaveLength(1);
  });
  it("rejects output that is not JSON", () => {
    expect(() => parsePlaces("sorry", caption)).toThrow();
  });
});

describe("content", () => {
  it.each(["http://example.com", "https://127.0.0.1/x", "https://localhost/x", "https://[::1]/", "https://intra.internal/", "https://user:pw@example.com/", "https://example.com:8443/"])("refuses %s", (u) => {
    expect(isSafeUrl(u)).toBe(false);
  });
  it("does not follow a redirect to a private address", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 302, headers: { location: "https://169.254.169.254/" } }));
    const out = await gatherContent(fetcher, "https://example.com/a", "other", []);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(out.text).toBe("");
  });
  it("reads OG tags and body text", () => {
    const p = parseHtml('<head><meta property="og:title" content="Rome &amp; more"><meta name="description" content="Eat at Roscioli"></head><body><script>x()</script><p>Then the Pantheon.</p></body>');
    expect(p).toMatchObject({ title: "Rome & more", description: "Eat at Roscioli", body: "Then the Pantheon." });
  });
  it("uses TikTok oEmbed for the caption", async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({ title: "Best view in Porto: Jardim do Morro", author_name: "ana" }));
    const out = await gatherContent(fetcher, "https://www.tiktok.com/@a/video/1", "tiktok", []);
    expect(out.text).toContain("Jardim do Morro");
    expect(out.author).toBe("ana");
  });
});

describe("searchPlaces", () => {
  it("falls back to Photon when Nominatim fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response("", { status: 429 }))
      .mockResolvedValueOnce(Response.json({ features: [{ properties: { name: "Kariye", osm_type: "W", osm_id: 7 }, geometry: { coordinates: [28.93, 41.03] } }] }));
    expect((await searchPlaces(fetcher, "kariye"))[0]).toMatchObject({ providerPlaceId: "W7", latitude: 41.03 });
  });
});

describe("analyze", () => {
  const extractor = { extract: async () => [{ name: "Kariye Camii", category: "historic", city: "Istanbul", country: "Turkey", evidence: "Kariye Camii'ne", confidence: 0.9 }] };
  const pause = async () => {};
  it("completes with a high-confidence match", async () => {
    const fetcher = vi.fn().mockImplementation(async () => Response.json(found));
    const out = await analyze({ fetcher, extractor, pause }, { url: null, platform: "other", texts: [caption] });
    expect(out.status).toBe("completed");
    expect(out.candidates[0]).toMatchObject({ confidenceLevel: "high", matches: [{ providerPlaceId: "W7" }] });
  });
  it("is partial and low confidence when search is down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetcher = vi.fn().mockRejectedValue(new Error("offline"));
    const out = await analyze({ fetcher, extractor, pause }, { url: null, platform: "other", texts: [caption] });
    expect(out).toMatchObject({ status: "partial", candidates: [{ confidenceLevel: "low", matches: [] }] });
  });
  it("asks for input when there is nothing to read", async () => {
    const out = await analyze({ fetcher: vi.fn().mockResolvedValue(new Response("", { status: 403 })), extractor, pause }, { url: "https://www.instagram.com/reel/x/", platform: "instagram", texts: [] });
    expect(out).toMatchObject({ status: "needs_input", error: "no_readable_content" });
  });
  it("fails honestly when the model is unavailable", async () => {
    const out = await analyze({ fetcher: vi.fn(), extractor: { extract: () => Promise.reject(new Error("quota")) }, pause }, { url: null, platform: "other", texts: [caption] });
    expect(out).toMatchObject({ status: "failed", candidates: [] });
  });
});

describe("video sections", () => {
  it("says whether a name was spoken or shown on screen", async () => {
    const { evidenceType } = await import("../src/services/analyze");
    const text = "Weekend in Lisbon\n\n[Said in the video]\nfirst stop is Time Out Market\n\n[On screen in the video]\nPASTÉIS DE BELÉM";
    expect(evidenceType("Time Out Market", text, "caption")).toBe("transcript");
    expect(evidenceType("Pastéis de Belém", text, "caption")).toBe("on_screen_text");
    expect(evidenceType("Weekend in Lisbon", text, "caption")).toBe("caption");
  });
  it("tidies repeated whisper lines", async () => {
    const { tidyTranscript } = await import("../src/services/transcribe");
    expect(tidyTranscript("Thank you.  Thank you. Thank you. Go to Kadıköy.")).toBe("Thank you. Go to Kadıköy.");
  });
});
