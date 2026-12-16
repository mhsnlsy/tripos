"use client";
// Demo mode: the whole app runs on sample data held in this tab's memory.
// Nothing is sent to the API or Supabase, and a reload starts the demo afresh.
import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import type { Analysis, Candidate, Collection, CollectionDetail, HomeData, Place, PlaceMatch, Trip, TripDetail } from "./api";

const FLAG = "tripos.demo";

export function isDemo() {
  try { return typeof window !== "undefined" && sessionStorage.getItem(FLAG) === "1"; } catch { return false; }
}
/** Turns demo mode on for this tab and opens Home. */
export function enterDemo(to = "/") {
  try { sessionStorage.setItem(FLAG, "1"); } catch { /* storage unavailable */ }
  window.location.assign(to);
}
/** Leaves demo mode and drops the sample data. */
export function exitDemo(to = "/") {
  try { sessionStorage.removeItem(FLAG); } catch { /* storage unavailable */ }
  window.location.assign(to);
}
/** false on the server and on the first client render, so markup always hydrates cleanly. */
export function useDemo() {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(isDemo()), []);
  return on;
}
export const DEMO_EMAIL = "demo@tripos";
export const demoSession = { access_token: "demo", user: { id: "demo", email: DEMO_EMAIL } } as unknown as Session;

// ---------------------------------------------------------------- sample places
type Seed = [key: string, name: string, category: string, address: string, city: string, country: string, lat: number, lon: number];
const SEEDS: Seed[] = [
  ["hagia-sophia", "Hagia Sophia", "historic", "Sultan Ahmet, Ayasofya Meydanı 1, Fatih", "Istanbul", "Türkiye", 41.0086, 28.9802],
  ["blue-mosque", "Blue Mosque", "historic", "Sultan Ahmet, Atmeydanı Cd. 7, Fatih", "Istanbul", "Türkiye", 41.0054, 28.9768],
  ["topkapi", "Topkapı Palace", "museum", "Cankurtaran, Babıhümayun Cd., Fatih", "Istanbul", "Türkiye", 41.0115, 28.9834],
  ["cistern", "Basilica Cistern", "historic", "Alemdar, Yerebatan Cd. 1/3, Fatih", "Istanbul", "Türkiye", 41.0084, 28.9778],
  ["suleymaniye", "Süleymaniye Mosque", "historic", "Süleymaniye, Prof. Sıddık Sami Onar Cd. 1, Fatih", "Istanbul", "Türkiye", 41.0162, 28.9639],
  ["grand-bazaar", "Grand Bazaar", "shop", "Beyazıt, Kalpakçılar Cd. 22, Fatih", "Istanbul", "Türkiye", 41.0107, 28.968],
  ["namli", "Namlı Gurme", "restaurant", "Kemankeş, Rıhtım Cd. 1/1, Karaköy", "Istanbul", "Türkiye", 41.0227, 28.9771],
  ["gulluoglu", "Karaköy Güllüoğlu", "cafe", "Kemankeş, Mumhane Cd. 171, Karaköy", "Istanbul", "Türkiye", 41.0222, 28.9772],
  ["ciya", "Çiya Sofrası", "restaurant", "Caferağa, Güneşli Bahçe Sk. 43, Kadıköy", "Istanbul", "Türkiye", 40.9903, 29.0247],
  ["pandeli", "Pandeli", "restaurant", "Spice Bazaar 1, Eminönü", "Istanbul", "Türkiye", 41.017, 28.9707],
  ["hafiz-mustafa", "Hafız Mustafa 1864", "cafe", "Hobyar, Hamidiye Cd. 84, Sirkeci", "Istanbul", "Türkiye", 41.0155, 28.9757],
  ["galata", "Galata Tower", "viewpoint", "Bereketzade, Galata Kulesi, Beyoğlu", "Istanbul", "Türkiye", 41.0256, 28.9741],
  ["ortakoy", "Ortaköy Mosque", "historic", "Mecidiye, İskele Meydanı, Beşiktaş", "Istanbul", "Türkiye", 41.0473, 29.0269],
  ["dolmabahce", "Dolmabahçe Palace", "museum", "Vişnezade, Dolmabahçe Cd., Beşiktaş", "Istanbul", "Türkiye", 41.0391, 29.0004],
  ["maidens-tower", "Maiden’s Tower", "viewpoint", "Salacak, Üsküdar", "Istanbul", "Türkiye", 41.0211, 29.0041],
  ["rumeli", "Rumeli Fortress", "historic", "Rumeli Hisarı, Yahya Kemal Cd. 42, Sarıyer", "Istanbul", "Türkiye", 41.0849, 29.0566],
  ["pierre-loti", "Pierre Loti Hill", "viewpoint", "Merkez, Balmumcu Sk., Eyüpsultan", "Istanbul", "Türkiye", 41.0539, 28.9336],
  ["fushimi", "Fushimi Inari Taisha", "historic", "68 Fukakusa Yabunouchichō, Fushimi Ward", "Kyoto", "Japan", 34.9671, 135.7727],
  ["vermillion", "Vermillion Espresso Bar", "cafe", "85 Fukakusa Ichinotsubochō, Fushimi Ward", "Kyoto", "Japan", 34.9663, 135.7713],
  ["kiyomizu", "Kiyomizu-dera", "historic", "1-294 Kiyomizu, Higashiyama Ward", "Kyoto", "Japan", 34.9949, 135.785],
  ["kinkakuji", "Kinkaku-ji", "historic", "1 Kinkakujichō, Kita Ward", "Kyoto", "Japan", 35.0394, 135.7292],
  ["arashiyama", "Arashiyama Bamboo Grove", "nature", "Sagaogurayama Tabuchiyamachō, Ukyō Ward", "Kyoto", "Japan", 35.017, 135.6719],
  ["nishiki", "Nishiki Market", "shop", "Nishikikōji-dōri, Nakagyō Ward", "Kyoto", "Japan", 35.005, 135.7649],
  ["timeout", "Time Out Market", "restaurant", "Av. 24 de Julho 49, Cais do Sodré", "Lisbon", "Portugal", 38.7071, -9.1459],
  ["senhora-monte", "Miradouro da Senhora do Monte", "viewpoint", "Largo Monte, Graça", "Lisbon", "Portugal", 38.7193, -9.1325],
  ["manteigaria", "Manteigaria", "cafe", "Rua do Loreto 2, Chiado", "Lisbon", "Portugal", 38.7107, -9.1433],
  ["manteigaria-tom", "Manteigaria (Time Out Market)", "cafe", "Av. 24 de Julho 49, Cais do Sodré", "Lisbon", "Portugal", 38.7072, -9.1457],
];
const match = (s: Seed): PlaceMatch => ({
  provider: "osm", providerPlaceId: `demo/${s[0]}`, name: s[1], category: s[2], address: s[3], city: s[4], country: s[5], latitude: s[6], longitude: s[7],
});
const CATALOG: PlaceMatch[] = SEEDS.map(match);
const byKey = (key: string) => CATALOG.find((m) => m.providerPlaceId === `demo/${key}`)!;
/** Extra names a visitor might type for a sample place. */
const ALIASES: Record<string, string[]> = {
  "hagia-sophia": ["ayasofya", "aya sofya"], "blue-mosque": ["sultanahmet mosque", "sultan ahmed mosque"], topkapi: ["topkapi"],
  cistern: ["yerebatan"], "grand-bazaar": ["kapalıçarşı", "kapali carsi", "kapalicarsi"], namli: ["namli"], gulluoglu: ["gulluoglu", "güllüoğlu"],
  ciya: ["ciya"], galata: ["galata kulesi"], ortakoy: ["ortakoy"], dolmabahce: ["dolmabahce"], "maidens-tower": ["kız kulesi", "kiz kulesi", "maidens tower"],
  rumeli: ["rumeli hisarı", "rumeli hisari"], fushimi: ["fushimi inari"], vermillion: ["vermillion cafe", "vermillion"], kiyomizu: ["kiyomizu"],
  kinkakuji: ["golden pavilion", "kinkakuji"], arashiyama: ["arashiyama"], timeout: ["time out market"], "senhora-monte": ["senhora do monte"],
};
const fold = (s: string) => s.toLocaleLowerCase("en").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i").replace(/’/g, "'");

// ---------------------------------------------------------------- the in-memory store
interface DemoAnalysis {
  id: string; status: Analysis["status"]; errorCode: string | null; requestedAt: string;
  source: Analysis["source"];
  candidates: (Omit<Candidate, "place"> & { placeId: string | null })[];
}
interface DemoCollection { id: string; title: string; description: string | null; favorite: boolean; items: { placeId: string; note: string | null }[] }
interface DemoTrip {
  id: string; title: string; destination: string | null; startsOn: string | null; endsOn: string | null; notes: string | null;
  days: { id: string; number: number; items: { itemId: string; placeId: string; note: string | null }[] }[];
}

let seq = 0;
const newId = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `demo-${Date.now()}-${++seq}`);
const isoDay = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const addDays = (date: string, n: number) => new Date(Date.parse(date + "T00:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

function seed() {
  const places = new Map<string, Place & { providerPlaceId: string }>();
  for (const m of CATALOG) {
    const key = m.providerPlaceId.slice(5);
    places.set(`p-${key}`, { id: `p-${key}`, providerPlaceId: m.providerPlaceId, name: m.name, category: m.category, address: m.address, city: m.city, country: m.country, latitude: m.latitude, longitude: m.longitude });
  }
  const col = (id: string, title: string, description: string | null, keys: [string, string?][]): DemoCollection =>
    ({ id, title, description, favorite: false, items: keys.map(([k, note]) => ({ placeId: `p-${k}`, note: note ?? null })) });
  const collections: DemoCollection[] = [
    col("c-old-city", "Istanbul old city", "The big sights, all walkable from Sultanahmet.", [
      ["hagia-sophia", "Free to enter, closed to visitors during prayer times."], ["blue-mosque"], ["topkapi", "Harem needs a separate ticket."], ["cistern"], ["suleymaniye"], ["grand-bazaar", "Closed on Sundays."],
    ]),
    col("c-food", "Istanbul food", "Breakfasts, baklava and lunch spots friends keep recommending.", [
      ["namli", "Order the breakfast plate for two."], ["gulluoglu"], ["ciya"], ["pandeli", "Upstairs, above the Spice Bazaar gate."], ["hafiz-mustafa"],
    ]),
    col("c-bosphorus", "Bosphorus & views", null, [["galata"], ["ortakoy"], ["dolmabahce", "Closed on Mondays."], ["maidens-tower"], ["rumeli"], ["pierre-loti"]]),
    col("c-kyoto", "Kyoto, first visit", "From Mika’s notes.", [["fushimi", "Go before 7 to beat the crowds."], ["vermillion"], ["kiyomizu"], ["kinkakuji"], ["arashiyama"], ["nishiki"]]),
  ];
  const day = (n: number, stops: [string, string?][]) => ({ id: newId(), number: n, items: stops.map(([k, note]) => ({ itemId: newId(), placeId: `p-${k}`, note: note ?? null })) });
  const start = isoDay(24);
  const trips: DemoTrip[] = [
    {
      id: "t-istanbul", title: "Three days in Istanbul", destination: "Istanbul", startsOn: start, endsOn: addDays(start, 2),
      notes: "Museum Pass covers Topkapı and Hagia Sophia’s upper gallery. Ferry cards work on trams too.",
      days: [
        day(1, [["hagia-sophia", "Be there at 9:00, before the tour groups."], ["cistern"], ["blue-mosque"], ["topkapi"], ["hafiz-mustafa", "Baklava break on the way to the tram."]]),
        day(2, [["grand-bazaar"], ["suleymaniye", "Terrace behind the mosque for the Golden Horn view."], ["pandeli", "Lunch, booked for 13:00."], ["galata", "Sunset slot."]]),
        day(3, [["namli", "Breakfast."], ["gulluoglu"], ["dolmabahce"], ["ortakoy"], ["rumeli"]]),
      ],
    },
    {
      id: "t-kyoto", title: "Kyoto in spring", destination: "Kyoto", startsOn: null, endsOn: null, notes: null,
      days: [day(1, [["fushimi"], ["vermillion"], ["kiyomizu"], ["nishiki"]]), day(2, [["arashiyama"], ["kinkakuji"]])],
    },
  ];
  const ev = (description: string) => [{ type: "caption", description }];
  const cand = (key: string, original: string, conf: Candidate["confidenceLevel"], evidence: string, status: Candidate["status"], alt: string[] = []): DemoAnalysis["candidates"][number] => {
    const m = byKey(key);
    return {
      id: newId(), name: original, category: m.category, city: m.city, country: m.country, confidenceLevel: conf, status,
      evidence: ev(evidence), matches: [m, ...alt.map(byKey)], placeId: status === "confirmed" ? `p-${key}` : null,
    };
  };
  const text = (t: string): Analysis["source"] => ({ url: null, text: t, platform: "other", title: null, author: null, image: null });
  const analyses: DemoAnalysis[] = [
    {
      id: "a-lisbon", status: "completed", errorCode: null, requestedAt: ago(42),
      source: text("Lisbon tips from Ana: Time Out Market for lunch, sunset at Miradouro da Senhora do Monte, pastéis at Manteigaria. Skip the queue for tram 28."),
      candidates: [
        cand("timeout", "Time Out Market", "high", "Recommended for lunch.", "pending"),
        cand("senhora-monte", "Miradouro da Senhora do Monte", "high", "Named as the place to watch the sunset.", "pending"),
        cand("manteigaria", "Manteigaria", "medium", "Named for pastéis de nata. There is more than one branch.", "pending", ["manteigaria-tom"]),
        {
          id: newId(), name: "Tram 28", category: "attraction", city: "Lisbon", country: "Portugal", confidenceLevel: "low", status: "pending",
          evidence: ev("Mentioned as a queue to skip, so it may not be a place to save."), matches: [], placeId: null,
        },
      ],
    },
    {
      id: "a-karakoy", status: "completed", errorCode: null, requestedAt: ago(60 * 26),
      source: text("Best breakfast in Karaköy: Namlı Gurme for the spread, then baklava at Karaköy Güllüoğlu. Walk up to Galata Tower after."),
      candidates: [
        cand("namli", "Namlı Gurme", "high", "Named as the best breakfast in Karaköy.", "confirmed"),
        cand("gulluoglu", "Karaköy Güllüoğlu", "high", "Named for baklava after breakfast.", "confirmed"),
        cand("galata", "Galata Tower", "high", "The walk ends at the tower.", "confirmed"),
      ],
    },
    {
      id: "a-kyoto", status: "completed", errorCode: null, requestedAt: ago(60 * 24 * 4),
      source: text("Mika’s Kyoto notes: Fushimi Inari before 7, coffee at Vermillion on the way down. Kiyomizu-dera at dusk, Nishiki Market for snacks, and the bamboo grove in Arashiyama first thing on day two."),
      candidates: [
        cand("fushimi", "Fushimi Inari", "high", "Visit before 7 in the morning.", "confirmed"),
        cand("vermillion", "Vermillion", "medium", "Coffee on the way down from Fushimi Inari.", "confirmed"),
        cand("kiyomizu", "Kiyomizu-dera", "high", "Recommended at dusk.", "confirmed"),
        cand("nishiki", "Nishiki Market", "high", "Named for snacks.", "confirmed"),
        cand("arashiyama", "Bamboo grove in Arashiyama", "high", "First thing on day two.", "confirmed"),
      ],
    },
  ];
  return { places, collections, trips, analyses, byProvider: new Map(CATALOG.map((m) => [m.providerPlaceId, `p-${m.providerPlaceId.slice(5)}`])) };
}

let db: ReturnType<typeof seed> | null = null;
const store = () => (db ??= seed());

// ---------------------------------------------------------------- reads
const placeOut = (id: string): Place => {
  const p = store().places.get(id)!;
  return { id: p.id, name: p.name, category: p.category, address: p.address, city: p.city, country: p.country, latitude: p.latitude, longitude: p.longitude };
};
const savedIds = () => new Set(store().collections.flatMap((c) => c.items.map((i) => i.placeId)));
const tripOut = (t: DemoTrip): TripDetail => ({
  id: t.id, title: t.title, destination: t.destination, startsOn: t.startsOn, endsOn: t.endsOn, notes: t.notes,
  days: t.days.map((d) => ({
    id: d.id, number: d.number, date: t.startsOn ? addDays(t.startsOn, d.number - 1) : null,
    places: d.items.map((i) => ({ ...placeOut(i.placeId), itemId: i.itemId, note: i.note })),
  })),
});
const analysisOut = (a: DemoAnalysis): Analysis => ({
  id: a.id, status: a.status, errorCode: a.errorCode, source: a.source,
  candidates: a.candidates.map(({ placeId, ...c }) => ({ ...c, place: placeId ? placeOut(placeId) : null })),
});

// ---------------------------------------------------------------- writes
function upsertPlace(m: PlaceMatch) {
  const s = store();
  const known = s.byProvider.get(m.providerPlaceId);
  if (known) return known;
  const id = newId();
  s.places.set(id, { id, providerPlaceId: m.providerPlaceId, name: m.name, category: m.category, address: m.address, city: m.city, country: m.country, latitude: m.latitude, longitude: m.longitude });
  s.byProvider.set(m.providerPlaceId, id);
  return id;
}
function addToCollection(placeId: string, collectionId: string | null | undefined) {
  const s = store();
  let col = collectionId ? s.collections.find((c) => c.id === collectionId) : s.collections.find((c) => c.favorite);
  if (collectionId && !col) throw new Error("Not found");
  if (!col) { col = { id: newId(), title: "Saved", description: null, favorite: true, items: [] }; s.collections.push(col); }
  if (!col.items.some((i) => i.placeId === placeId)) col.items.push({ placeId, note: null });
  return col.id;
}
/** Finds sample places named in what a visitor pastes; anything else is outside the demo. */
function findIn(text: string) {
  const hay = fold(text);
  const found: { m: PlaceMatch; said: string }[] = [];
  for (const m of CATALOG) {
    const key = m.providerPlaceId.slice(5);
    if (key === "manteigaria-tom") continue;
    // Longest name first, so "Fushimi Inari" wins over a shorter alias.
    const names = [m.name, ...(ALIASES[key] ?? [])].sort((x, y) => y.length - x.length);
    const hit = names.find((n) => hay.includes(fold(n)));
    if (hit) {
      const at = hay.indexOf(fold(hit));
      found.push({ m, said: fold(text).length === text.length ? text.slice(at, at + hit.length) : hit });
    }
  }
  return found;
}
const sentenceWith = (text: string, name: string) => {
  const parts = text.split(/(?<=[.!?:\n])\s+/);
  return parts.find((p) => fold(p).includes(fold(name))) ?? text;
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const notFound = () => new Error("This isn’t part of the demo.");

/** Answers the same paths as the real API, from the sample data. */
export async function demoApi(path: string, method: string, body: unknown): Promise<unknown> {
  const s = store();
  const b = (body ?? {}) as Record<string, unknown>;
  const [p, query = ""] = path.split("?");
  const seg = p!.split("/").filter(Boolean);
  const is = (m: string, ...parts: (string | null)[]) =>
    method === m && seg.length === parts.length && parts.every((x, i) => x === null || x === seg[i]);
  await wait(method === "GET" ? 120 : 220);

  if (is("GET", "home")) {
    const items = [...s.analyses].sort((a, c) => c.requestedAt.localeCompare(a.requestedAt));
    return {
      placeCount: savedIds().size,
      analyses: items.map((a) => ({
        id: a.id, status: a.status, url: a.source.url, platform: a.source.platform, title: a.source.title ?? a.source.text?.slice(0, 120) ?? null,
        image: null, placeCount: a.candidates.filter((c) => c.status !== "rejected").length, requestedAt: a.requestedAt,
      })),
    } satisfies HomeData;
  }
  if (is("POST", "shares")) {
    const a: DemoAnalysis = {
      id: newId(), status: "received", errorCode: null, requestedAt: new Date().toISOString(), candidates: [],
      source: { url: (b.sourceUrl as string) ?? null, text: (b.sharedText as string) ?? null, platform: "other", title: null, author: null, image: null },
    };
    s.analyses.push(a);
    return { analysisId: a.id };
  }
  if (is("GET", "analyses", null, "results")) {
    const a = s.analyses.find((x) => x.id === seg[1]);
    if (!a) throw notFound();
    return analysisOut(a);
  }
  if (is("POST", "analyses", null, "run")) {
    const a = s.analyses.find((x) => x.id === seg[1]);
    if (!a) throw notFound();
    await wait(1600);
    const text = [a.source.text, b.extraText as string | null].filter(Boolean).join("\n");
    const found = findIn(text);
    a.status = "completed";
    a.errorCode = found.length ? null : "demo_examples_only";
    a.candidates = found.map(({ m, said }) => ({
      id: newId(), name: said, category: m.category, city: m.city, country: m.country, confidenceLevel: "high", status: "pending",
      evidence: [{ type: "caption", description: `Named in the text: “${sentenceWith(text, said).slice(0, 160)}”` }],
      matches: m.name === "Manteigaria" ? [m, byKey("manteigaria-tom")] : [m], placeId: null,
    }));
    return analysisOut(a);
  }
  if (is("POST", "candidates", null)) {
    const a = s.analyses.find((x) => x.candidates.some((c) => c.id === seg[1]));
    const c = a?.candidates.find((x) => x.id === seg[1]);
    if (!c) throw notFound();
    if (b.decision === "save") {
      const placeId = upsertPlace(b.place as PlaceMatch);
      const collectionId = addToCollection(placeId, b.collectionId as string | null);
      c.status = "confirmed"; c.placeId = placeId;
      return { placeId, collectionId };
    }
    c.status = b.decision === "reject" ? "rejected" : "pending";
    return {};
  }
  if (is("GET", "places", "search")) {
    const q = fold(new URLSearchParams(query).get("q") ?? "");
    const words = q.split(/[\s,]+/).filter((w) => w.length > 1);
    if (!words.length) throw new Error("Type at least two characters");
    const items = CATALOG.filter((m) => {
      const hay = fold([m.name, m.city, m.address, ...(ALIASES[m.providerPlaceId.slice(5)] ?? [])].join(" "));
      return words.every((w) => hay.includes(w));
    });
    return { items: items.slice(0, 8) };
  }
  if (is("GET", "places")) {
    const ids = savedIds();
    return { items: [...ids].map(placeOut).sort((x, y) => x.name.localeCompare(y.name)) };
  }
  if (is("POST", "places")) {
    const placeId = upsertPlace(b.place as PlaceMatch);
    return { placeId, collectionId: addToCollection(placeId, b.collectionId as string | null) };
  }

  if (is("GET", "collections")) {
    return { items: s.collections.map((c): Collection => ({ id: c.id, title: c.title, description: c.description, placeCount: c.items.length })) };
  }
  if (is("POST", "collections")) {
    const c: DemoCollection = { id: newId(), title: String(b.title).trim(), description: (b.description as string)?.trim() || null, favorite: false, items: [] };
    s.collections.unshift(c);
    return { id: c.id };
  }
  const col = seg[0] === "collections" && seg[1] ? s.collections.find((c) => c.id === seg[1]) : undefined;
  if (is("GET", "collections", null)) {
    if (!col) throw notFound();
    return { id: col.id, title: col.title, description: col.description, places: col.items.map((i) => ({ ...placeOut(i.placeId), note: i.note })) } satisfies CollectionDetail;
  }
  if (is("PUT", "collections", null)) {
    if (!col) throw notFound();
    col.title = String(b.title).trim(); col.description = (b.description as string)?.trim() || null;
    return { id: col.id };
  }
  if (is("DELETE", "collections", null)) {
    s.collections = s.collections.filter((c) => c !== col);
    return undefined;
  }
  if (is("PATCH", "collections", null, "places", null)) {
    const item = col?.items.find((i) => i.placeId === seg[3]);
    if (!item) throw notFound();
    item.note = (b.note as string)?.trim() || null;
    return undefined;
  }
  if (is("DELETE", "collections", null, "places", null)) {
    if (!col) throw notFound();
    col.items = col.items.filter((i) => i.placeId !== seg[3]);
    return undefined;
  }

  const tripIn = (t: DemoTrip, v: Record<string, unknown>) => {
    const startsOn = (v.startsOn as string) || null, endsOn = (v.endsOn as string) || null;
    if (startsOn && endsOn && endsOn < startsOn) throw new Error("End date must not be before start date");
    Object.assign(t, { title: String(v.title).trim(), destination: (v.destination as string)?.trim() || null, startsOn, endsOn, notes: (v.notes as string)?.trim() || null });
    const n = startsOn && endsOn ? Math.round((Date.parse(endsOn) - Date.parse(startsOn)) / 86_400_000) + 1 : 1;
    if (n > 120) throw new Error("A trip can be at most 120 days long");
    while (t.days.length < n) t.days.push({ id: newId(), number: t.days.length + 1, items: [] });
  };
  if (is("GET", "trips")) {
    const order = (t: DemoTrip) => t.startsOn ?? "9999";
    return {
      items: [...s.trips].sort((a, c) => order(a).localeCompare(order(c))).map((t): Trip => ({
        id: t.id, title: t.title, destination: t.destination, startsOn: t.startsOn, endsOn: t.endsOn, placeCount: t.days.reduce((n, d) => n + d.items.length, 0),
      })),
    };
  }
  if (is("POST", "trips")) {
    const t: DemoTrip = { id: newId(), title: "", destination: null, startsOn: null, endsOn: null, notes: null, days: [] };
    tripIn(t, b);
    s.trips.push(t);
    return { id: t.id };
  }
  const trip = seg[0] === "trips" && seg[1] ? s.trips.find((t) => t.id === seg[1]) : undefined;
  if (is("GET", "trips", null)) { if (!trip) throw notFound(); return tripOut(trip); }
  if (is("PUT", "trips", null)) { if (!trip) throw notFound(); tripIn(trip, b); return { id: trip.id }; }
  if (is("DELETE", "trips", null)) { s.trips = s.trips.filter((t) => t !== trip); return undefined; }
  if (is("POST", "trips", null, "days")) {
    if (!trip) throw notFound();
    trip.days.push({ id: newId(), number: trip.days.length + 1, items: [] });
    return undefined;
  }
  if (is("POST", "trip-days", null, "places")) {
    const d = s.trips.flatMap((t) => t.days).find((x) => x.id === seg[1]);
    if (!d) throw notFound();
    if (!d.items.some((i) => i.placeId === b.placeId)) d.items.push({ itemId: newId(), placeId: String(b.placeId), note: null });
    return undefined;
  }
  if (is("PATCH", "trip-items", null)) {
    const d = s.trips.flatMap((t) => t.days).find((x) => x.items.some((i) => i.itemId === seg[1]));
    if (!d) throw notFound();
    const i = d.items.findIndex((x) => x.itemId === seg[1]);
    const swap = (j: number) => { if (j >= 0 && j < d.items.length) [d.items[i], d.items[j]] = [d.items[j]!, d.items[i]!]; };
    if (b.action === "up") swap(i - 1);
    else if (b.action === "down") swap(i + 1);
    else if (b.action === "remove") d.items.splice(i, 1);
    else if (b.action === "note") d.items[i]!.note = (b.note as string)?.trim() || null;
    return undefined;
  }
  if (is("DELETE", "account")) throw new Error("There’s no account in the demo.");
  throw notFound();
}
