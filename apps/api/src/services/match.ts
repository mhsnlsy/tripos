/** Finds a place saved in Google Maps on the open map, and says whether the answer can be trusted without asking. */
import { categoryFromName, metresBetween, nameLikeness, SAME_NAME, shortName, type LatLon } from "../../../mobile/lib/google-lists";
import { areaAround, type Area, type PlaceMatch } from "./geocode";

export interface MatchQuery {
  key: string;
  name: string;
  /** The place's own position, when the export had one. */
  at: LatLon | null;
  /** Roughly where it is: often within 200 m, usually within 10 km, sometimes wrong. */
  hint: LatLon | null;
  address: string | null;
}
/** A place as the library keeps it. "google": known only from the person's own export. */
export type SavedMatch = Omit<PlaceMatch, "provider" | "names" | "latitude" | "longitude"> & { provider: "osm" | "google"; latitude: number | null; longitude: number | null };
export interface MatchResult {
  /** sure: save it. check: the person should look first. none: nothing on the open map fits. */
  status: "sure" | "check" | "none";
  place: SavedMatch | null;
  /** For "check": the likeliest first. */
  options: SavedMatch[];
}

/** Same name this close to the hint: the same place. A wrong hint doesn't land next to a namesake by chance. */
const NEAR_HINT_M = 300;
/** How far around a hint to look. */
const HINT_KM = 12;
/** One of a kind in its city, so one exact name in the area is enough. Cafés, shops and restaurants have branches. */
const LANDMARK = new Set(["museum", "historic", "nature", "viewpoint", "beach", "neighborhood", "attraction"]);

const strip = ({ names: _names, ...m }: PlaceMatch): SavedMatch => m; // eslint-disable-line @typescript-eslint/no-unused-vars
const at = (m: PlaceMatch): LatLon => ({ lat: m.latitude, lon: m.longitude });

export async function matchPlace(
  search: (q: string, area?: Area) => Promise<PlaceMatch[]>,
  whereIs: (p: LatLon) => Promise<{ city: string | null; country: string | null; address: string | null } | null>,
  q: MatchQuery,
): Promise<MatchResult> {
  const names = [q.name, shortName(q.name)].filter((n): n is string => !!n);
  const likeness = (m: PlaceMatch) => Math.max(...names.flatMap((n) => [m.name, ...(m.names ?? [])].map((o) => nameLikeness(n, o))));
  const centre = q.at ?? q.hint;
  const from = (m: PlaceMatch) => (centre ? metresBetween(centre, at(m)) : 0);
  const look = async (area?: Area) => {
    const out = new Map<string, { m: PlaceMatch; like: number; d: number }>();
    for (const n of names) {
      for (const m of await search(n, area)) out.set(m.providerPlaceId, { m, like: likeness(m), d: from(m) });
      if ([...out.values()].some((r) => r.like >= SAME_NAME)) break;
    }
    return [...out.values()].sort((a, b) => Number(b.like >= SAME_NAME) - Number(a.like >= SAME_NAME) || a.d - b.d || b.like - a.like);
  };

  if (q.at) {
    // The position is known. The open map only adds the address and the kind of place, when it has the same place there.
    const same = (await look(areaAround(q.at.lat, q.at.lon, 0.3))).filter((r) => r.like >= SAME_NAME && r.d <= 200);
    if (same[0]) return { status: "sure", place: strip(same[0].m), options: [] };
    const w = await whereIs(q.at);
    return { status: "sure", options: [], place: { provider: "google", providerPlaceId: q.key, name: q.name, category: categoryFromName(q.name),
      address: q.address ?? w?.address ?? null, city: w?.city ?? null, country: w?.country ?? null, latitude: q.at.lat, longitude: q.at.lon } };
  }

  const local = q.hint ? await look(areaAround(q.hint.lat, q.hint.lon, HINT_KM)) : [];
  const same = local.filter((r) => r.like >= SAME_NAME);
  const first = same[0];
  if (first) {
    if (first.d <= NEAR_HINT_M) return { status: "sure", place: strip(first.m), options: [] };
    // Everything of that name in the area is one and the same landmark (its gate, its stop and itself, side by side).
    const landmark = same.find((r) => LANDMARK.has(r.m.category));
    if (landmark && landmark.like === 1 && same.every((r) => metresBetween(at(r.m), at(landmark.m)) <= NEAR_HINT_M))
      return { status: "sure", place: strip(landmark.m), options: [] };
  }
  // No namesake around the hint: it may be wrong (Mount Fuji's is 90 km off), so look everywhere, but then always ask.
  const wide = first ? [] : (await look()).filter((r) => r.like >= SAME_NAME);
  const options = [...wide, ...local.filter((r) => r.like >= 0.6)].slice(0, 4).map((r) => strip(r.m));
  return { status: options.length ? "check" : "none", place: null, options };
}
