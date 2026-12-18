import { distanceLabel, metres, minutesLabel } from "./route";

type Stop = { itemId: string; id: string; city: string | null; address?: string | null; latitude: number | null; longitude: number | null };
type Located = { latitude: number; longitude: number };
const has = (s: { latitude: number | null; longitude: number | null }): s is Located & typeof s => s.latitude !== null && s.longitude !== null;

/** Stops closer than this to another stop of a base share that base: you can sleep in one place and reach all of them. */
const BASE_KM = 20;
/** Stops this close together are one outing and are never split over two days. */
const SPOT_KM = 2;
/** How many stops a full sightseeing day holds before it gets crowded. */
const PER_DAY = 3;

/** Nearest-neighbour order, starting from the stop closest to `from` (or the first stop). Stops without a location go last. */
function nearest<S extends Stop>(stops: S[], from?: Located | null): S[] {
  const pts = stops.filter(has);
  const rest = stops.filter((s) => !has(s));
  if (pts.length < 2) return [...pts, ...rest];
  let first = 0;
  if (from) for (let i = 1; i < pts.length; i++) if (metres(from, pts[i] as Located) < metres(from, pts[first] as Located)) first = i;
  const left = [...pts], out = left.splice(first, 1);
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
const key = (s: Stop) => s.city?.trim().toLocaleLowerCase() || "";

/** Address parts that name an area, most specific first: no house numbers, postcodes or the country (the last part). */
const parts = (address: string | null | undefined) => (address ?? "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, -1).filter((x) => !/\d/.test(x));

/**
 * The name of the place a group of stops is in: the most specific area that every stop's address shares (so Shibuya and
 * Chuo both give Tokyo), or else the city most of them are in.
 */
export function baseName(stops: Stop[]): string | null {
  const lists = stops.map((s) => parts(s.address)).filter((l) => l.length);
  if (lists.length === stops.length && lists.length > 1) {
    const shared = lists[0]!.filter((x) => lists.every((l) => l.includes(x)));
    const name = shared.find((x) => !/prefecture|province|county|region|state|ward$/i.test(x)) ?? shared[0];
    if (name) return name;
  }
  const counts = new Map<string, number>();
  for (const s of stops) if (s.city?.trim()) counts.set(s.city.trim(), (counts.get(s.city.trim()) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/**
 * Groups stops into bases: places close enough to each other to stay in one hotel. Stops without a location join the base
 * with the same city, or the first base. Bases come in a short travel order starting from the base of the first stop.
 */
export function bases<S extends Stop>(stops: S[]): S[][] {
  const pts = stops.filter(has);
  const groups: S[][] = [];
  for (const s of pts) {
    const near = groups.filter((g) => g.some((o) => metres(o as Located, s as Located) <= BASE_KM * 1000));
    const merged = near.flat();
    for (const g of near) groups.splice(groups.indexOf(g), 1);
    groups.push([...merged, s]);
  }
  for (const s of stops.filter((x) => !has(x))) {
    const g = groups.find((x) => key(s) && x.some((o) => key(o) === key(s))) ?? groups[0];
    if (g) g.push(s); else groups.push([s]);
  }
  if (groups.length < 2) return groups.map((g) => stops.filter((s) => g.includes(s)));
  const firstStop = stops[0];
  const c = groups.map((g) => ({ g: stops.filter((s) => g.includes(s)), at: centre(g) }));
  const start = c.find((x) => firstStop && x.g.includes(firstStop)) ?? c[0]!;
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
  return order.map((x) => x.g);
}

/** Splits `total` days over groups by how many stops each has, at least one each (largest remainder). */
function share(sizes: number[], total: number): number[] {
  const all = sizes.reduce((a, b) => a + b, 0) || 1;
  const out = sizes.map(() => 1);
  const spare = total - sizes.length;
  const exact = sizes.map((n) => (n / all) * spare);
  exact.forEach((x, i) => (out[i]! += Math.floor(x)));
  let left = total - out.reduce((a, b) => a + b, 0);
  const byRest = exact.map((x, i) => ({ i, r: x - Math.floor(x) })).sort((a, b) => b.r - a.r || sizes[b.i]! - sizes[a.i]!);
  for (let k = 0; left > 0; k = (k + 1) % byRest.length, left--) out[byRest[k]!.i]!++;
  return out;
}

/** Cuts an ordered list of outings into `parts` consecutive days with about the same number of stops each. */
function spread<S>(spots: S[][], parts: number): S[][] {
  const out: S[][] = [];
  let from = 0;
  for (let i = 0; i < parts; i++) {
    const left = spots.slice(from).reduce((a, s) => a + s.length, 0);
    const want = left / (parts - i);
    const day: S[] = [];
    while (from < spots.length && (day.length === 0 || day.length + spots[from]!.length / 2 <= want) && spots.length - from > parts - i - 1) day.push(...spots[from++]!);
    out.push(day);
  }
  if (from < spots.length) out[out.length - 1]!.push(...spots.slice(from).flat());
  return out;
}

/**
 * Plans a trip of `days` days. Stops are grouped into bases (where you sleep), bases follow a short travel order, and each
 * base gets a run of days in a row by how much there is to see. Inside a base a day holds nearby stops, about three at most,
 * the first day in a new base is kept free for the journey when there is room, and spare days stay empty as free days
 * between the busy ones.
 * Returns one list per day, `days` lists long.
 */
export function planDays<S extends Stop>(stops: S[], days: number): S[][] {
  const n = Math.max(1, Math.floor(days));
  const groups = bases(stops);
  if (!groups.length) return Array.from({ length: n }, () => []);
  // Fewer days than bases: keep bases whole and fill the days in order.
  if (groups.length > n) {
    return Array.from({ length: n }, (_, d) => {
      const from = Math.floor((d * groups.length) / n), to = Math.floor(((d + 1) * groups.length) / n);
      return groups.slice(from, to).flatMap((g, i) => nearest(g, from + i > 0 ? centre(groups[from + i - 1]!) : null));
    });
  }
  const alloc = share(groups.map((g) => g.length), n);
  const out: S[][] = [];
  let prev: Located | null = null;
  groups.forEach((g, gi) => {
    const d = alloc[gi]!;
    const path = nearest(g, prev);
    prev = centre(g);
    const spots: S[][] = [];
    for (const s of path) {
      const last = spots[spots.length - 1]?.at(-1);
      if (last && has(last) && has(s) && metres(last as Located, s as Located) <= SPOT_KM * 1000 && spots[spots.length - 1]!.length < PER_DAY) spots[spots.length - 1]!.push(s);
      else spots.push([s]);
    }
    const travel = gi > 0 ? 1 : 0;
    // About two stops a day, so a stay of several days is used even when its stops sit close together.
    const need = Math.ceil(g.length / 2);
    // Too few spots for the busy days: split the biggest spot, keeping the walking order.
    while (spots.length < need) {
      let big = 0;
      spots.forEach((sp, i) => { if (sp.length > spots[big]!.length) big = i; });
      const sp = spots[big]!;
      if (sp.length < 2) break;
      const half = Math.ceil(sp.length / 2);
      spots.splice(big, 1, sp.slice(0, half), sp.slice(half));
    }
    // Leave the arrival day free when the base has days to spare; otherwise use every day.
    const skip = d - travel >= need ? travel : 0;
    const active = Math.max(1, Math.min(d - skip, need));
    const planned = spread(spots, active);
    // Spread the busy days over the stay, so a base starts and ends with sightseeing and its free days fall in between.
    const room = d - skip;
    const at = new Map(planned.map((day, i) => [skip + (active > 1 ? Math.round((i * (room - 1)) / (active - 1)) : 0), day]));
    for (let i = 0; i < d; i++) out.push(at.get(i) ?? []);
  });
  return out;
}

export type DayKind = { kind: "stay" | "free"; base: string | null } | { kind: "travel"; from: string | null; to: string | null };

/**
 * What each day of a trip is: a day of sightseeing in a base, a free day there, or a travel day between two bases. Works on
 * the days as they are now, so it follows the user's own changes.
 */
export function describeDays<S extends Stop>(days: S[][]): DayKind[] {
  const all = days.flat();
  const groups = bases(all);
  const nameOf = new Map<S, string | null>();
  for (const g of groups) { const name = baseName(g); for (const s of g) nameOf.set(s, name); }
  const dayBase = days.map((d) => {
    const counts = new Map<string | null, number>();
    for (const s of d) counts.set(nameOf.get(s) ?? null, (counts.get(nameOf.get(s) ?? null) ?? 0) + 1);
    return d.length ? [...counts].sort((a, b) => b[1] - a[1])[0]![0] : undefined;
  });
  return dayBase.map((b, i) => {
    if (b !== undefined) return { kind: "stay", base: b };
    let before: string | null | undefined, after: string | null | undefined;
    for (let j = i - 1; j >= 0 && before === undefined; j--) before = dayBase[j];
    for (let j = i + 1; j < dayBase.length && after === undefined; j++) after = dayBase[j];
    if (before !== undefined && after !== undefined && before !== after) {
      // Only the first empty day after leaving a base is the journey; the rest are free days in the next base.
      const firstGap = dayBase[i - 1] !== undefined;
      return firstGap ? { kind: "travel", from: before, to: after } : { kind: "free", base: after };
    }
    return { kind: "free", base: before ?? after ?? null };
  });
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
