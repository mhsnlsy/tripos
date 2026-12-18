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
/** A small place this close to a bigger base is visited as a day trip from it rather than moving hotel; farther places get a stay of their own. */
const DAYTRIP_KM = 20;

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
  const order = shortestPath(c.map((x) => x.at)).map((i) => c[i]!);
  // Travel the route from the end nearer the first place the user added, which is usually where the trip starts.
  const startAt = c.find((x) => firstStop && x.g.includes(firstStop))?.at;
  const far = (a: Located | null) => (a && startAt ? metres(startAt, a) : 0);
  if (far(order[order.length - 1]!.at) < far(order[0]!.at)) order.reverse();
  return order.map((x) => x.g);
}

/**
 * The order of points with the shortest total distance, as an open route (no return to the start). Exact for up to eight
 * points, otherwise nearest neighbour from every start, improved by reversing stretches (2-opt). Points without a location
 * go last.
 */
function shortestPath(at: (Located | null)[]): number[] {
  const idx = at.map((_, i) => i).filter((i) => at[i]);
  const rest = at.map((_, i) => i).filter((i) => !at[i]);
  const d = (a: number, b: number) => metres(at[a]!, at[b]!);
  const len = (p: number[]) => p.slice(1).reduce((t, x, i) => t + d(p[i]!, x), 0);
  let best = idx;
  if (idx.length <= 8) {
    let bestLen = Infinity;
    const walk = (path: number[], left: number[], sofar: number) => {
      if (sofar >= bestLen) return;
      if (!left.length) { bestLen = sofar; best = path; return; }
      for (const x of left) walk([...path, x], left.filter((y) => y !== x), sofar + (path.length ? d(path[path.length - 1]!, x) : 0));
    };
    walk([], idx, 0);
  } else {
    let bestLen = Infinity;
    for (const first of idx) {
      const path = [first], left = idx.filter((x) => x !== first);
      while (left.length) {
        const last = path[path.length - 1]!;
        let k = 0;
        for (let i = 1; i < left.length; i++) if (d(last, left[i]!) < d(last, left[k]!)) k = i;
        path.push(left.splice(k, 1)[0]!);
      }
      for (let better = true; better; ) {
        better = false;
        for (let i = 0; i < path.length - 1; i++) for (let j = i + 1; j < path.length; j++) {
          const flipped = [...path.slice(0, i), ...path.slice(i, j + 1).reverse(), ...path.slice(j + 1)];
          if (len(flipped) < len(path) - 1) { path.splice(0, path.length, ...flipped); better = true; }
        }
      }
      const l = len(path);
      if (l < bestLen) { bestLen = l; best = path; }
    }
  }
  return [...best, ...rest];
}

/** Splits `spare` days over groups by how many stops each has, groups with more stops first (largest remainder). */
function extraDays(sizes: number[], spare: number): number[] {
  const all = sizes.reduce((a, b) => a + b, 0) || 1;
  const exact = sizes.map((x) => (x / all) * spare);
  const out = exact.map(Math.floor);
  let left = spare - out.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => ({ i, r: x - Math.floor(x) })).sort((a, b) => b.r - a.r || sizes[b.i]! - sizes[a.i]!);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) out[order[k]!.i]!++;
  return out;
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
  // A small place near a bigger base is a day trip from there: no hotel change, no travel day.
  const trips = dayTrips(groups);
  const stays = groups.filter((g) => !trips.has(g));
  const tripsOf = (h: S[]) => groups.filter((g) => trips.get(g) === h);
  // Each stay first gets what it needs (its busy days, a travel day, a day per day trip); spare days then go to the
  // stays with the most to see, so a one-stop town does not get a run of empty days.
  const needs = stays.map((h, i) => Math.ceil(h.length / 2) + tripsOf(h).length + (i > 0 ? 1 : 0));
  const sizes = stays.map((h) => h.length + tripsOf(h).flat().length);
  const total = needs.reduce((a, b) => a + b, 0);
  const alloc = total <= n ? needs.map((x, i) => x + extraDays(sizes, n - total)[i]!) : share(sizes, n);
  const out: S[][] = [];
  let prev: Located | null = null;
  stays.forEach((g, gi) => {
    const d = alloc[gi]!;
    const extra = tripsOf(g);
    // Each day trip takes a day of its own, when the stay is long enough to keep a day for the base itself.
    const own = extra.length && d - extra.length >= 1 + (gi > 0 ? 1 : 0) ? d - extra.length : d;
    const plan = planStay(own === d && extra.length ? [...g, ...extra.flat()] : g, own, gi > 0, prev);
    if (own !== d) {
      // Put the day trips on the stay's free days, or between its busy days when it has none.
      for (const t of extra) {
        // A free day after the first day of sightseeing in the base, so you see the base before going out.
        const firstBusy = plan.findIndex((x) => x.length);
        const free = plan.findIndex((x, i) => !x.length && i > firstBusy);
        const day = nearest(t, centre(g));
        if (free >= 0) plan[free] = day;
        else plan.splice(firstBusy >= 0 ? firstBusy + 1 : plan.length, 0, day);
      }
      while (plan.length < d) plan.push([]);
    }
    prev = centre(g);
    out.push(...plan.slice(0, d));
  });
  return out;
}

/** Small groups (two stops at most) within day-trip reach of a bigger group, mapped to that group. */
function dayTrips<S extends Stop>(groups: S[][]): Map<S[], S[]> {
  const out = new Map<S[], S[]>();
  for (const g of groups) {
    if (g.length > 2) continue;
    const at = centre(g);
    // The host has more to see than the trip, so you stay there and go out for the day.
    if (!at) continue;
    let host: S[] | null = null, best = DAYTRIP_KM * 1000;
    for (const h of groups) {
      const c = centre(h);
      if (h === g || h.length <= g.length || h.length < 2 || !c) continue;
      const m = metres(at, c);
      if (m <= best) { best = m; host = h; }
    }
    if (host) out.set(g, host);
  }
  return out;
}

/** Plans `d` days in one base. The arrival day is kept free for the journey when the base is not the first and has room. */
function planStay<S extends Stop>(g: S[], d: number, arriving: boolean, from: Located | null): S[][] {
  const path = nearest(g, from);
  const spots: S[][] = [];
  for (const s of path) {
    const last = spots[spots.length - 1]?.at(-1);
    if (last && has(last) && has(s) && metres(last as Located, s as Located) <= SPOT_KM * 1000 && spots[spots.length - 1]!.length < PER_DAY) spots[spots.length - 1]!.push(s);
    else spots.push([s]);
  }
  const travel = arriving ? 1 : 0;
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
  return Array.from({ length: d }, (_, i) => at.get(i) ?? []);
}

export type DayKind =
  | { kind: "stay" | "free"; base: string | null }
  | { kind: "travel"; from: string | null; to: string | null }
  | { kind: "daytrip"; base: string | null; from: string | null };

/**
 * What each day of a trip is: a day of sightseeing in a base, a day trip from it, a free day there, or a travel day between
 * two bases. Works on the days as they are now, so it follows the user's own changes.
 */
export function describeDays<S extends Stop>(days: S[][]): DayKind[] {
  const all = days.flat();
  const groups = bases(all);
  const trips = dayTrips(groups);
  const nameOf = new Map<S, string | null>(), hostOf = new Map<S, string | null>();
  for (const g of groups) {
    const name = baseName(g), host = trips.get(g);
    for (const s of g) { nameOf.set(s, name); hostOf.set(s, host ? baseName(host) : name); }
  }
  const pick = (d: S[], of: Map<S, string | null>) => {
    const counts = new Map<string | null, number>();
    for (const s of d) counts.set(of.get(s) ?? null, (counts.get(of.get(s) ?? null) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1])[0]![0];
  };
  // Where you sleep each day with stops: a day trip still sleeps in its host base.
  const dayBase = days.map((d) => (d.length ? pick(d, hostOf) : undefined));
  return dayBase.map((b, i) => {
    if (b !== undefined) {
      const seen = pick(days[i]!, nameOf);
      return seen !== b ? { kind: "daytrip", base: seen, from: b } : { kind: "stay", base: b };
    }
    let before: string | null | undefined, after: string | null | undefined;
    for (let j = i - 1; j >= 0 && before === undefined; j--) before = dayBase[j];
    for (let j = i + 1; j < dayBase.length && after === undefined; j++) after = dayBase[j];
    if (before !== undefined && after !== undefined && before !== after) {
      // The empty day just before the next base's first busy day is the journey; earlier ones are free days where you are.
      const lastGap = dayBase[i + 1] !== undefined;
      return lastGap ? { kind: "travel", from: before, to: after } : { kind: "free", base: before };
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
