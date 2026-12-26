import { gatherContent, type Fetcher } from "./content";
import type { PlaceExtractor } from "./extract";
import { areaAround, searchPlaces, type Area, type PlaceMatch } from "./geocode";

const fold = (s: string) => s.toLocaleLowerCase("en").normalize("NFKD").replace(/\p{M}/gu, "").replace(/ı/g, "i").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * The same place named more than once (in several screenshots, or in the caption and the video) becomes one: the first
 * mention wins, with its city and country filled from a later one when it had none, and the higher confidence.
 */
export function mergeSameNames<P extends { name: string; city: string | null; country: string | null; confidence: number }>(places: P[]): P[] {
  const out: P[] = [];
  for (const p of places) {
    const k = fold(p.name);
    const same = out.find((q) => fold(q.name) === k && (!q.city || !p.city || fold(q.city) === fold(p.city)));
    if (!same) { out.push({ ...p }); continue; }
    same.city ??= p.city;
    same.country ??= p.country;
    same.confidence = Math.max(same.confidence, p.confidence);
  }
  return out;
}

/** English and local names the place search uses for the same country. */
const COUNTRY_ALIASES: Record<string, string> = {
  turkiye: "turkey", "republic of turkiye": "turkey", usa: "united states", us: "united states", "united states of america": "united states",
  uk: "united kingdom", "great britain": "united kingdom", england: "united kingdom", scotland: "united kingdom", wales: "united kingdom",
  holland: "netherlands", "the netherlands": "netherlands", "czech republic": "czechia", deutschland: "germany", espana: "spain", italia: "italy",
};
export const countryKey = (c: string | null | undefined) => { const f = fold(c ?? ""); return f ? COUNTRY_ALIASES[f] ?? f : ""; };

/** The city and country most of the post's places share, so a name with no city of its own is looked for there. */
export function sharedArea(places: { city: string | null; country: string | null }[]): { city: string | null; country: string } | null {
  const counts = new Map<string, { n: number; country: string; cities: Map<string, { n: number; city: string }> }>();
  for (const p of places) {
    const k = countryKey(p.country);
    if (!k) continue;
    const e = counts.get(k) ?? { n: 0, country: p.country!, cities: new Map() };
    e.n++;
    if (p.city) { const ck = fold(p.city); const c = e.cities.get(ck) ?? { n: 0, city: p.city }; c.n++; e.cities.set(ck, c); }
    counts.set(k, e);
  }
  const top = [...counts.values()].sort((a, b) => b.n - a.n)[0];
  if (!top) return null;
  const city = [...top.cities.values()].sort((a, b) => b.n - a.n)[0]?.city ?? null;
  return { city, country: top.country };
}

/** A search hit counts only when it carries the name: "Magnum" is not the state of Rio Grande do Sul. Place words don't count. */
export function namesMatch(name: string, found: string, placeWords: string[] = []): boolean {
  const skip = new Set(placeWords.flatMap((w) => fold(w).split(" ")));
  const words = (x: string) => fold(x).split(" ").filter((t) => t && !skip.has(t));
  const a = words(name), b = words(found);
  if (!a.length || !b.length) return !a.length && !b.length && !!fold(name) && fold(name) === fold(found);
  const as = a.join(" "), bs = b.join(" ");
  if (as.includes(bs) || bs.includes(as)) return true;
  const long = new Set(a.filter((t) => t.length >= 3));
  return b.some((t) => long.has(t));
}

const km = (a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) => {
  const r = Math.PI / 180, dLat = (b.latitude - a.latitude) * r, dLon = (b.longitude - a.longitude) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * r) * Math.cos(b.latitude * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

/** How far around a place already found to look first for the others: a shop in a mall, a cafe on the same street. */
const NEAR_KM = 3;

export function confidenceFor(name: string, modelConfidence: number, matches: PlaceMatch[]): "high" | "medium" | "low" {
  const top = matches[0];
  if (!top || modelConfidence < 0.5) return "low";
  const a = fold(name), b = fold(top.name);
  return (a.includes(b) || b.includes(a)) && modelConfidence >= 0.75 ? "high" : "medium";
}

/** Headings the apps put before text read from a shared video, so evidence can say where a name came from. */
export const SECTION_SPOKEN = "[Said in the video]";
export const SECTION_ON_SCREEN = "[On screen in the video]";

export function evidenceType(quote: string, text: string, fallback: string): string {
  const q = fold(quote);
  if (!q) return fallback;
  const parts = text.split(/^(\[Said in the video\]|\[On screen in the video\])$/m);
  for (let i = 1; i < parts.length; i += 2) {
    if (fold(parts[i + 1] ?? "").includes(q)) return parts[i] === SECTION_SPOKEN ? "transcript" : "on_screen_text";
  }
  return fallback;
}

export interface AnalysisOutcome {
  status: "completed" | "partial" | "needs_input" | "failed";
  error: string | null;
  source: { title: string | null; author: string | null; image: string | null };
  candidates: unknown[];
}

export async function analyze(
  deps: {
    fetcher: Fetcher; extractor: PlaceExtractor; pause?: (ms: number) => Promise<void>;
    /** Place search, optionally inside an area; when it queues requests itself (shared slots), set searchGapMs to 0. */
    search?: (q: string, area?: Area) => Promise<PlaceMatch[]>; searchGapMs?: number;
  },
  input: { url: string | null; platform: string; texts: (string | null | undefined)[] },
): Promise<AnalysisOutcome> {
  const pause = deps.pause ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const search = deps.search ?? ((q: string, area?: Area) => searchPlaces(deps.fetcher, q, {}, area));
  // Without a shared queue, keep to Nominatim's one request a second within this analysis at least.
  const gap = deps.searchGapMs ?? 1100;
  const wait = async () => { if (gap > 0) await pause(gap); };
  const { text, ...source } = await gatherContent(deps.fetcher, input.url, input.platform, input.texts);
  if (text.trim().length < 8) return { status: "needs_input", error: "no_readable_content", source, candidates: [] };

  let places;
  try {
    places = await deps.extractor.extract(text);
  } catch {
    return { status: "failed", error: "extraction_unavailable", source, candidates: [] };
  }
  if (!places.length) return { status: "needs_input", error: "no_places_found", source, candidates: [] };
  places = mergeSameNames(places);

  // Places named with their own city are looked up first; the first one found anchors the rest, so a Godiva or a Magnum
  // seen in a video shot in Istanbul is the shop there, not one in another country. Nothing found there means unresolved.
  const area = sharedArea(places);
  const order = places.map((p, i) => ({ p, i })).sort((a, b) => Number(!a.p.city) - Number(!b.p.city) || a.i - b.i);
  let anchor: PlaceMatch | null = null;
  let searches = 0;
  const look = async (q: string, box?: Area) => { if (searches++ > 0) await wait(); return search(q, box); };
  const results: { matches: PlaceMatch[] }[] = [];
  let unresolved = 0;
  for (const { p, i } of order) {
    const city = p.city ?? area?.city ?? null;
    const country = p.country ?? area?.country ?? null;
    const placeWords = [city, country, area?.city, area?.country].filter((w): w is string => !!w);
    const wanted = countryKey(country);
    const fits = (list: PlaceMatch[]) => list.filter((m) => namesMatch(p.name, m.name, placeWords) && (!wanted || !m.country || countryKey(m.country) === wanted));
    let matches: PlaceMatch[] = [];
    try {
      if (anchor) matches = fits(await look(p.name, areaAround(anchor.latitude, anchor.longitude, NEAR_KM)));
      if (!matches.length) matches = fits(await look([p.name, city, country].filter(Boolean).join(", ")));
      if (!matches.length && city) matches = fits(await look([p.name, city].join(" ")));
    } catch { /* shown to the user as unresolved; they can search by hand */ }
    if (anchor) {
      const a = anchor;
      matches.sort((x, y) => km(a, x) - km(a, y));
      // A name with no place of its own and several branches in town, none of them by the anchor: which one the video
      // shows can't be told, so it stays unresolved rather than pointing at the wrong branch.
      if (!p.city && matches.length > 1 && km(a, matches[0]!) > NEAR_KM) matches = [];
    }
    if (!anchor && matches[0] && area && countryKey(matches[0].country) === countryKey(area.country)) anchor = matches[0];
    if (!matches.length) unresolved++;
    results[i] = { matches };
  }
  // Two names can turn out to be the same place on the map (a batch of screenshots often shows one place twice):
  // keep the first and drop the rest, so the list names each place once.
  const seenPlace = new Set<string>();
  const keep = places.map((_, i) => {
    const top = results[i]!.matches[0];
    if (!top) return true;
    const key = `${top.provider}:${top.providerPlaceId}`;
    if (seenPlace.has(key)) return false;
    seenPlace.add(key);
    return true;
  });
  const candidates = places.flatMap((p, i) => !keep[i] ? [] : [{
    name: p.name, category: p.category, city: p.city, country: p.country,
    confidenceLevel: confidenceFor(p.name, p.confidence, results[i]!.matches),
    evidence: [{ type: evidenceType(p.evidence, text, input.url ? "metadata" : "caption"), description: p.evidence }],
    matches: results[i]!.matches.slice(0, 3),
  }]);
  return { status: unresolved ? "partial" : "completed", error: null, source, candidates };
}
