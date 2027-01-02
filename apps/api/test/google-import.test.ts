import { describe, expect, it, vi } from "vitest";
import { hintFromUrl, isMapsUrl, metresBetween, nameLikeness, parseCsv, positionFromUrl, readExport, SAME_NAME, shortName } from "../../mobile/lib/google-lists";
import type { Area, PlaceMatch } from "../src/services/geocode";
import { matchPlace, type MatchQuery } from "../src/services/match";

const maps = (name: string, id: string) => `https://www.google.com/maps/place/${encodeURIComponent(name).replace(/%20/g, "+")}/data=!4m2!3m1!1s${id}`;

describe("reading an export", () => {
  it("reads quoted fields with commas, quotes and line breaks", () => {
    expect(parseCsv('\uFEFFTitle,Note\r\n"A, B","say ""hi""\nthere"\r\n')).toEqual([["Title", "Note"], ["A, B", 'say "hi"\nthere']]);
  });
  it("reads a list with Turkish and Japanese names, notes and a description line", () => {
    const text = `Kyoto'da görülecekler\n\nTitle,Note,URL,Tags,Comment\n清水寺,sabah erken git,${maps("清水寺", "0x600108d385dcfb07:0x62af658650c434ba")},🏯,\n`
      + `"Karaköy Güllüoğlu - Nadir Güllü","fıstıklı, az şerbetli",${maps("Karaköy Güllüoğlu", "0x14cab9e1d5b0c0b1:0x1")},,çok iyi\n`;
    const { lists } = readExport([{ path: "Takeout/Kaydedilenler/Gitmek istediklerim.csv", text }]);
    expect(lists).toHaveLength(1);
    expect(lists[0]).toMatchObject({ title: "Gitmek istediklerim", description: "Kyoto'da görülecekler" });
    expect(lists[0]!.places.map((p) => [p.name, p.note])).toEqual([["清水寺", "sabah erken git"], ["Karaköy Güllüoğlu - Nadir Güllü", "fıstıklı, az şerbetli\nçok iyi"]]);
    expect(lists[0]!.places[0]!.key).toBe("0x600108d385dcfb07:0x62af658650c434ba");
  });
  it("finds the columns when the header is in Turkish", () => {
    const { lists } = readExport([{ path: "Yıldızlı yerler.csv", text: `Başlık,Not,Bağlantı,Etiketler,Yorum\nKız Kulesi,,${maps("Kız Kulesi", "0x14cab7e1f0c3b0a1:0x2")},,\n` }]);
    expect(lists[0]!.places[0]).toMatchObject({ name: "Kız Kulesi", note: null });
  });
  it("names empty lists, leaves out what isn't a place, and takes a name from the link when the title is missing", () => {
    const out = readExport([
      { path: "Takeout/Saved/Boş.csv", text: "Title,Note,URL,Tags,Comment\n,,,,\n" },
      { path: "Takeout/Saved/Favorite pages.csv", text: "Title,Note,URL,Tags,Comment\nBir yazı,,https://example.com/a,,\n" },
      { path: "Takeout/Saved/A.csv", text: `Title,Note,URL,Comment\n,,${maps("Galata Kulesi", "0x14cab9e7a7777c43:0x4c76cf3dcc8b330b")},\n` },
      { path: "Takeout/archive_browser.csv", text: "a,b\n1,2\n" },
    ]);
    expect(out.empty).toEqual(["Boş"]);
    expect(out.notPlaces).toBe(1);
    expect(out.lists.map((l) => [l.title, l.places[0]!.name])).toEqual([["A", "Galata Kulesi"]]);
  });
  it("joins a list split over two files and drops repeats", () => {
    const row = (n: number) => `Yer ${n},,${maps(`Yer ${n}`, `0x14cab9e7a7777c4${n}:0x${n}`)},,`;
    const head = "Title,Note,URL,Tags,Comment\n";
    const { lists } = readExport([{ path: "Liste.csv", text: head + [row(1), row(2)].join("\n") }, { path: "Liste(1).csv", text: head + [row(2), row(3)].join("\n") }]);
    expect(lists.map((l) => l.places.length)).toEqual([3]);
  });
  it("reads starred places with their positions and ignores reviews", () => {
    const f = (props: object) => JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Point", coordinates: [28.9744, 41.0256] }, properties: props }] });
    const starred = { date: "2024-01-01T00:00:00Z", google_maps_url: "http://maps.google.com/?cid=5509", location: { name: "Galata Kulesi", address: "Beyoğlu", country_code: "TR" } };
    const out = readExport([{ path: "Saved Places.json", text: f(starred) }, { path: "Reviews.json", text: f({ ...starred, five_star_rating_published: 5 }) }]);
    expect(out.lists).toHaveLength(1);
    expect(out.lists[0]!.places[0]).toMatchObject({ key: "cid:5509", name: "Galata Kulesi", address: "Beyoğlu", at: { lat: 41.0256, lon: 28.9744 } });
  });
  it("keeps a zero position as unknown", () => {
    const text = JSON.stringify({ features: [{ geometry: { coordinates: [0, 0] }, properties: { google_maps_url: "http://maps.google.com/?cid=7", location: { name: "X yeri" } } }] });
    expect(readExport([{ path: "s.json", text }]).lists[0]!.places[0]!.at).toBeNull();
  });
});

describe("links", () => {
  it("knows a place on Google Maps from other links", () => {
    for (const u of ["https://www.google.com/maps/place/A/data=!4m2", "https://www.google.com.tr/maps/search/41.0,29.0", "https://maps.google.com/?cid=1", "https://maps.app.goo.gl/x"]) expect(isMapsUrl(u)).toBe(true);
    for (const u of ["https://www.google.com/search?q=a", "https://evil.com/maps/place/A", "https://google.com.evil.com/maps/"]) expect(isMapsUrl(u)).toBe(false);
  });
  it("reads a dropped pin's position", () => {
    expect(positionFromUrl("https://www.google.com/maps/search/41.0151,28.9795")).toEqual({ lat: 41.0151, lon: 28.9795 });
    expect(positionFromUrl("https://www.google.com/maps/place/?q=35.67,139.73")).toEqual({ lat: 35.67, lon: 139.73 });
    expect(positionFromUrl(maps("1881,1938 Kafe", "0x1:0x2"))).toBeNull();
  });
  // Public links whose addresses also carry the place's coordinates.
  it.each([
    ["Kadıköy", "0x14cac790b17ba89d:0xd2d24ea0437a7ee2", 40.981867, 29.0576302, 600],
    ["Çokgez", "0x14cacf00055fc95d:0x9f95d52287258942", 41.0047045, 29.208795, 2500],
  ])("hints at where %s is", (_n, id, lat, lon, within) => {
    expect(metresBetween(hintFromUrl(maps("x", id))!, { lat, lon })).toBeLessThan(within);
  });
  it("gives no hint without an id", () => expect(hintFromUrl("https://maps.google.com/?cid=1")).toBeNull());
});

describe("names", () => {
  it.each([
    ["Karaköy Güllüoğlu", "KARAKOY GULLUOGLU"], ["Sensō-ji", "Senso-ji"], ["Mikla Restaurant", "Mikla"], ["Kız Kulesi", "Kiz Kulesi"], ["清水寺", "清水寺"], ["Topkapı Sarayı", "Topkapi Saray"],
  ])("%s is %s", (a, b) => expect(nameLikeness(a, b)).toBeGreaterThanOrEqual(SAME_NAME));
  it.each([
    ["Osaka", "Osaka Castle"], ["Galata", "Galata Kulesi"], ["Topkapı Sarayı", "Dolmabahçe Sarayı"], ["カフェ 花", "カフェ 空"], ["Starbucks", "Starbucks Reserve Galataport"],
    ["Örnek Yer 001", "Örnek Yer 002"], ["Ankara Üniversitesi A Kapısı", "Ankara Üniversitesi B Kapısı"], ["京都市立病院", "京都私立病院"], ["Büyük Otogar Tuvaleti (Kadın)", "Büyük Otogar Tuvaleti (Erkek)"],
  ])("%s is not %s", (a, b) => expect(nameLikeness(a, b)).toBeLessThan(SAME_NAME));
  it("drops what follows the name", () => {
    expect(shortName("Karaköy Güllüoğlu - Nadir Güllü")).toBe("Karaköy Güllüoğlu");
    expect(shortName("Kyoto, Japan")).toBe("Kyoto");
    expect(shortName("Mikla")).toBeNull();
  });
});

const hint = { lat: 41.02, lon: 28.97 };
const osm = (name: string, lat: number, lon: number, category = "cafe", names?: string[]): PlaceMatch =>
  ({ provider: "osm", providerPlaceId: `N${name}${lat}`, name, category, address: null, city: "Istanbul", country: "Türkiye", latitude: lat, longitude: lon, ...(names && { names }) });
const ask = (q: Partial<MatchQuery>, near: PlaceMatch[], everywhere: PlaceMatch[] = []) => {
  const search = vi.fn(async (_q: string, area?: Area) => (area ? near : everywhere));
  return matchPlace(search, async () => ({ city: "Fatih", country: "Türkiye", address: "Bir sokak" }), { key: "0x1:0x2", name: "Mandabatmaz", at: null, hint, address: null, ...q });
};

describe("matchPlace", () => {
  it("is sure of the same name next to the hint, in another language too", async () => {
    expect(await ask({}, [osm("Mandabatmaz", 41.0205, 28.9702)])).toMatchObject({ status: "sure", place: { name: "Mandabatmaz" } });
    const r = await ask({ name: "鹿苑寺" }, [osm("Kinkaku-ji", 41.0201, 28.97, "historic", ["金閣寺", "鹿苑寺"])]);
    expect(r).toMatchObject({ status: "sure", place: { name: "Kinkaku-ji" } });
    expect(r.place).not.toHaveProperty("names");
  });
  it("asks when a café of that name is kilometres from the hint: it may be another branch", async () => {
    expect(await ask({}, [osm("Mandabatmaz", 41.06, 28.99)])).toMatchObject({ status: "check", place: null, options: [{ name: "Mandabatmaz" }] });
  });
  it("is sure of a landmark that is alone in the area, and asks when there are two", async () => {
    const far = osm("Kız Kulesi", 41.0, 29.02, "attraction");
    expect(await ask({ name: "Kız Kulesi" }, [far])).toMatchObject({ status: "sure" });
    expect(await ask({ name: "Kız Kulesi" }, [far, osm("Kız Kulesi", 41.05, 28.95, "other")])).toMatchObject({ status: "check" });
  });
  it("looks everywhere when the hint is wrong, and then always asks", async () => {
    expect(await ask({ name: "Mount Fuji" }, [], [osm("Mount Fuji", 35.36, 138.72, "nature")])).toMatchObject({ status: "check", options: [{ name: "Mount Fuji" }] });
  });
  it("says none rather than offering something unlike it", async () => {
    expect(await ask({}, [osm("Kahve Dünyası", 41.02, 28.97)], [osm("Manda", 1, 1)])).toEqual({ status: "none", place: null, options: [] });
  });
  it("keeps a known position, with the open map's city when it has no such place", async () => {
    const pin = { lat: 41.0151, lon: 28.9795 };
    expect(await ask({ name: "Yıldız Çay Bahçesi", at: pin, hint: pin }, [])).toMatchObject({
      status: "sure", place: { provider: "google", providerPlaceId: "0x1:0x2", latitude: 41.0151, longitude: 28.9795, city: "Fatih", category: "nature" } });
  });
});
