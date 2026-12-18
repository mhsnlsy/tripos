import { distanceLabel, metres, minutesLabel } from "./route";

type Stop = { itemId: string; id: string; city: string | null; latitude: number | null; longitude: number | null };
type Located = { latitude: number; longitude: number };
const has = (s: { latitude: number | null; longitude: number | null }): s is Located & typeof s => s.latitude !== null && s.longitude !== null;

/** Nearest-neighbour order from the first stop. Stops without a location go last, as they were. */
function nearest<S extends Stop>(stops: S[]): S[] {
  const pts = stops.filter(has);
  const rest = stops.filter((s) => !has(s));
  if (pts.length < 2) return [...pts, ...rest];
  const left = pts.slice(1), out = [pts[0]!];
  while (left.length) {
    const last = out[out.length - 1] as Located;
    let best = 0;
    for (let i = 1; i < left.length; i++) if (metres(last, left[i] as Located) < metres(last, left[best] as Located)) best = i;
    out.push(left.splice(best, 1)[0]!);
  }
  return [...out, ...rest];
}
const centre = (stops: Stop[]): Located | null => {
  const pts = stops.filter(has) as unknown as Located[];
  return pts.length ? { latitude: pts.reduce((a, p) => a + p.latitude, 0) / pts.length, longitude: pts.reduce((a, p) => a + p.longitude, 0) / pts.length } : null;
};

/**
 * Splits every stop of a trip into `days` days: stops of one city stay together, cities follow a short path from the first
 * one, and inside a city each day is a run of nearby stops. Returns one list per day.
 */
export function planDays<S extends Stop>(stops: S[], days: number): S[][] {
  const n = Math.max(1, Math.min(days, stops.length || 1));
  const groups = new Map<string, S[]>();
  for (const s of stops) { const k = s.city?.trim().toLocaleLowerCase() || "?"; groups.set(k, [...(groups.get(k) ?? []), s]); }
  let cities = [...groups.values()];
  const firstKey = stops[0]?.city?.trim().toLocaleLowerCase() || "?";
  if (cities.length > 1) {
    const c = cities.map((g) => ({ g, at: centre(g) }));
    const start = c.find((x) => x.g === groups.get(firstKey)) ?? c[0]!;
    const order = [start], left = c.filter((x) => x !== start);
    while (left.length) {
      const last = order[order.length - 1]!.at;
      let best = 0;
      if (last) for (let i = 1; i < left.length; i++) {
        const a = left[i]!.at, b = left[best]!.at;
        if (a && (!b || metres(last, a) < metres(last, b))) best = i;
      }
      order.push(left.splice(best, 1)[0]!);
    }
    cities = order.map((x) => x.g);
  }
  const ordered = cities.map((g) => nearest(g));
  if (cities.length > n) return chunk(ordered.flat(), n);
  // Give each city at least one day, the rest by how many stops it has.
  const share = ordered.map(() => 1);
  for (let extra = n - ordered.length; extra > 0; extra--) {
    let best = 0;
    for (let i = 1; i < ordered.length; i++) if (ordered[i]!.length / (share[i]! + 1) > ordered[best]!.length / (share[best]! + 1)) best = i;
    share[best]!++;
  }
  return ordered.flatMap((g, i) => chunk(g, share[i]!));
}
function chunk<S>(list: S[], parts: number): S[][] {
  const out: S[][] = [];
  for (let i = 0, from = 0; i < parts; i++) {
    const size = Math.round((list.length - from) / (parts - i));
    out.push(list.slice(from, from + size));
    from += size;
  }
  return out;
}

/** A rough way to get from one stop to the next, from the straight-line distance. Estimates, not timetables. */
export function legHint(a: { latitude: number | null; longitude: number | null }, b: { latitude: number | null; longitude: number | null }): { icon: "navigation" | "map" | "truck"; text: string } | null {
  if (!has(a) || !has(b)) return null;
  const d = metres(a, b), road = d * 1.3;
  const around = (min: number) => `about ${minutesLabel(Math.max(5, Math.round(min / 5) * 5))}`;
  if (d < 1200) return { icon: "navigation", text: `${around(road / 75)} on foot · ${distanceLabel(d)}` };
  if (d < 40000) return { icon: "map", text: `${around(road / 333 + 8)} by public transport or ${around(road / 500 + 3)} by taxi · ${distanceLabel(d)}` };
  return { icon: "truck", text: `${around(road / 1100)} by road · ${distanceLabel(d)} · see Getting around for trains and flights` };
}
