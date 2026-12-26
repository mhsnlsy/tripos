import { describe, expect, it, vi } from "vitest";
import { analyze, mergeSameNames, namesMatch, sharedArea } from "../src/services/analyze";
import { canonicalTikTok, gatherContent, isSafeUrl, parseHtml } from "../src/services/content";
import { parsePlaces } from "../src/services/extract";
import { searchPlaces, type Area, type PlaceMatch } from "../src/services/geocode";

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
  it("follows a TikTok share-sheet short link to the video before asking oEmbed", async () => {
    const redirect = (to: string) => new Response(null, { status: 301, headers: { location: to } });
    const fetcher = vi.fn(async (url: string) => {
      if (url === "https://vt.tiktok.com/ZSG9Fau4p/") return redirect("https://m.tiktok.com/v/7449000000000000001.html?_r=1&u_code=x");
      if (url.startsWith("https://m.tiktok.com/v/")) return redirect("https://www.tiktok.com/@gezgin/video/7449000000000000001?_t=8s&_r=1");
      if (url === `https://www.tiktok.com/oembed?url=${encodeURIComponent("https://www.tiktok.com/@gezgin/video/7449000000000000001")}`)
        return Response.json({ title: "Karaköy'de Özsüt'te kahvaltı", author_name: "gezgin" });
      return new Response("<title>TikTok - Make Your Day</title>", { headers: { "content-type": "text/html" } });
    });
    const out = await gatherContent(fetcher, "https://vt.tiktok.com/ZSG9Fau4p/", "tiktok", []);
    expect(out.text).toContain("Özsüt");
    expect(out.author).toBe("gezgin");
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
  it("drops TikTok's generic page title when the caption can't be read", async () => {
    const fetcher = vi.fn(async (url: string) =>
      url.startsWith("https://www.tiktok.com/oembed") ? new Response("", { status: 400 })
      : new Response("<title>TikTok - Make Your Day</title>", { headers: { "content-type": "text/html" } }));
    const out = await gatherContent(fetcher, "https://www.tiktok.com/@a/video/1234567", "tiktok", []);
    expect(out.title).toBeNull();
    expect(out.text).toBe("");
  });
  it("only follows TikTok short links within TikTok", async () => {
    const fetcher = vi.fn<(url: string) => Promise<Response>>(async () => new Response(null, { status: 302, headers: { location: "https://169.254.169.254/" } }));
    await gatherContent(fetcher, "https://vt.tiktok.com/ZS1/", "tiktok", []);
    expect(fetcher.mock.calls.map(([u]) => u)).not.toContain("https://169.254.169.254/");
  });
});

describe("canonicalTikTok", () => {
  it.each([
    ["https://www.tiktok.com/@ana/video/7300000000000000001?_t=1&_r=1", "https://www.tiktok.com/@ana/video/7300000000000000001"],
    ["https://m.tiktok.com/v/7300000000000000001.html?u_code=1", "https://www.tiktok.com/@/video/7300000000000000001"],
    ["https://www.tiktok.com/@ana/photo/7300000000000000001", "https://www.tiktok.com/@ana/photo/7300000000000000001"],
    ["https://vt.tiktok.com/ZSG9Fau4p/", null],
    ["https://example.com/@ana/video/7300000000000000001", null],
  ])("%s", (input, want) => expect(canonicalTikTok(input)).toBe(want));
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

describe("places in one area", () => {
  const pause = async () => {};
  const m = (name: string, country: string, latitude: number, longitude: number, id: string): PlaceMatch => ({
    provider: "osm", providerPlaceId: id, name, category: "shop", address: null, city: null, country, latitude, longitude,
  });
  const extractor = { extract: async () => [
    { name: "GODIVA", category: "shop", city: null, country: null, evidence: "GODIVA", confidence: 0.8 },
    { name: "Tersane İstanbul", category: "other", city: "Istanbul", country: "Turkey", evidence: "Tersane İstanbul", confidence: 0.9 },
    { name: "MAGNUM", category: "shop", city: null, country: null, evidence: "MAGNUM", confidence: 0.8 },
  ] };
  const tersane = m("Tersane İstanbul", "Türkiye", 41.0358, 28.9551, "W1");
  it("looks for chain shops next to the place the video is in, and never in another country", async () => {
    const calls: [string, Area | undefined][] = [];
    const search = async (q: string, area?: Area): Promise<PlaceMatch[]> => {
      calls.push([q, area]);
      if (q.startsWith("Tersane")) return [tersane];
      if (q === "GODIVA" && area) return [m("Godiva", "Türkiye", 41.2, 29.1, "far"), m("Godiva", "Türkiye", 41.036, 28.956, "near")];
      if (q.startsWith("MAGNUM")) return [m("Magnum", "Netherlands", 53.4, 6.8, "nl"), m("Rio Grande do Sul", "Türkiye", 41.0, 29.0, "x")];
      return [];
    };
    const out = await analyze({ fetcher: vi.fn(), extractor, pause, search }, { url: null, platform: "other", texts: ["Tersane İstanbul GODIVA MAGNUM"] });
    expect(calls[0]![0]).toBe("Tersane İstanbul, Istanbul, Turkey");
    expect(calls[1]).toEqual(["GODIVA", expect.objectContaining({ south: expect.any(Number) })]);
    expect(out.candidates.map((c: any) => c.name)).toEqual(["GODIVA", "Tersane İstanbul", "MAGNUM"]); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(out.candidates[0]).toMatchObject({ matches: [{ providerPlaceId: "near" }, { providerPlaceId: "far" }] });
    expect(out.candidates[2]).toMatchObject({ matches: [] });
    expect(out.status).toBe("partial");
  });
  it("finds the area from the other places and keeps the right country", () => {
    expect(sharedArea([{ city: null, country: null }, { city: "Istanbul", country: "Turkey" }, { city: "Kadıköy", country: "Türkiye" }]))
      .toEqual({ city: "Istanbul", country: "Turkey" });
    expect(namesMatch("Magnum", "Rio Grande do Sul")).toBe(false);
    expect(namesMatch("Karaköy Güllüoğlu", "Güllüoğlu Karaköy")).toBe(true);
    expect(namesMatch("Kahve Istanbul", "Istanbul", ["Istanbul"])).toBe(false);
  });
  it("leaves a chain unresolved when none of its branches is by the place the video is in", async () => {
    const search = async (q: string, area?: Area): Promise<PlaceMatch[]> =>
      q.startsWith("Tersane") ? [tersane] : q.startsWith("GODIVA") && !area ? [m("Godiva", "Türkiye", 41.08, 29.01, "a"), m("Godiva", "Türkiye", 40.98, 29.03, "b")] : [];
    const out = await analyze({ fetcher: vi.fn(), extractor, pause, search }, { url: null, platform: "other", texts: ["Tersane İstanbul GODIVA MAGNUM"] });
    expect(out.candidates[0]).toMatchObject({ name: "GODIVA", matches: [] });
    expect(out.candidates[1]).toMatchObject({ matches: [{ providerPlaceId: "W1" }] });
  });
});

describe("a batch of screenshots", () => {
  const pause = async () => {};
  const p = (name: string, city: string | null, confidence = 0.8) => ({ name, category: "cafe", city, country: city ? "Turkey" : null, evidence: name, confidence });
  it("names a place once when several pictures show it", () => {
    expect(mergeSameNames([p("Karaköy Güllüoğlu", null, 0.6), p("karakoy gulluoglu", "Istanbul", 0.9), p("Galata Tower", "Istanbul")]))
      .toEqual([{ ...p("Karaköy Güllüoğlu", "Istanbul", 0.9), country: "Turkey", evidence: "Karaköy Güllüoğlu" }, p("Galata Tower", "Istanbul")]);
    expect(mergeSameNames([p("Starbucks", "Istanbul"), p("Starbucks", "Ankara")])).toHaveLength(2);
  });
  it("drops a second name that turns out to be the same place on the map", async () => {
    const extractor = { extract: async () => [p("Galata Kulesi", "Istanbul"), p("Galata Tower", "Istanbul")] };
    const tower: PlaceMatch = { provider: "osm", providerPlaceId: "N3", name: "Galata Kulesi", category: "viewpoint", address: null, city: "Istanbul", country: "Türkiye", latitude: 41.0256, longitude: 28.9742 };
    const out = await analyze({ fetcher: vi.fn(), extractor, pause, search: async () => [tower] }, { url: null, platform: "other", texts: ["Galata Kulesi ... Galata Tower"] });
    expect(out.candidates).toHaveLength(1);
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

describe("shared place-search cache and queue", () => {
  const hit = { provider: "osm" as const, providerPlaceId: "W7", name: "Kariye", category: "historic", address: null, city: null, country: null, latitude: 41.03, longitude: 28.93 };
  const store = (over: Partial<import("../src/services/geocode").GeocoderStore> = {}) => ({
    get: vi.fn().mockResolvedValue(null), put: vi.fn().mockResolvedValue(undefined),
    slot: vi.fn().mockResolvedValue(0), pauseProvider: vi.fn().mockResolvedValue(undefined), ...over,
  });

  it("answers from the cache without calling a provider", async () => {
    const s = store({ get: vi.fn().mockResolvedValue([hit]) });
    const fetcher = vi.fn();
    expect(await searchPlaces(fetcher, "  Kariye ", { store: s })).toEqual([hit]);
    expect(s.get).toHaveBeenCalledWith("kariye");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("waits for its slot, then caches what it found", async () => {
    const s = store({ slot: vi.fn().mockResolvedValue(900) });
    const pause = vi.fn().mockResolvedValue(undefined);
    const fetcher = vi.fn().mockResolvedValue(Response.json(found));
    const out = await searchPlaces(fetcher, "Kariye Camii", { store: s, pause });
    expect(pause).toHaveBeenCalledWith(900);
    expect(s.slot).toHaveBeenCalledWith("nominatim", 1100, expect.any(Number));
    expect(s.put).toHaveBeenCalledWith("kariye camii", out);
  });

  it("skips a busy provider and pauses one that refuses us", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const busy = store({ slot: vi.fn().mockResolvedValueOnce(-1).mockResolvedValueOnce(0) });
    const photonOnly = vi.fn().mockResolvedValue(Response.json({ features: [{ properties: { name: "Kariye", osm_type: "W", osm_id: 7 }, geometry: { coordinates: [28.93, 41.03] } }] }));
    expect(await searchPlaces(photonOnly, "kariye", { store: busy })).toHaveLength(1);
    expect(photonOnly.mock.calls[0]![0]).toContain("photon");

    const refused = store();
    const fetcher = vi.fn().mockResolvedValueOnce(new Response("", { status: 429 })).mockResolvedValueOnce(Response.json({ features: [] }));
    expect(await searchPlaces(fetcher, "nowhere", { store: refused })).toEqual([]);
    expect(refused.pauseProvider).toHaveBeenCalledWith("nominatim", 600);
    expect(refused.put).toHaveBeenCalledWith("nowhere", []);
  });

  it("still searches when the cache is down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const down = store({ get: vi.fn().mockRejectedValue(new Error("db")), slot: vi.fn().mockRejectedValue(new Error("db")), put: vi.fn().mockRejectedValue(new Error("db")) });
    expect(await searchPlaces(vi.fn().mockResolvedValue(Response.json(found)), "kariye", { store: down })).toHaveLength(1);
  });

  it("uses a configured provider address and can turn one off", async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({ features: [] }));
    await searchPlaces(fetcher, "x y", { nominatimUrl: "off", photonUrl: "https://geo.example.com/" });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0]![0]).toMatch(/^https:\/\/geo\.example\.com\/api\/\?/);
  });
});
