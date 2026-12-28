import { metres } from "./route";

type Here = { latitude: number; longitude: number };
type Place = { category: string; latitude: number | null; longitude: number | null };

/** How long people usually stay, in minutes. A guess from the kind of place; hotels aren't somewhere to drop by. */
const STAY: Record<string, number> = {
  cafe: 35, restaurant: 60, bar: 60, museum: 75, historic: 40, attraction: 40, viewpoint: 20, nature: 45, beach: 60, neighborhood: 45, shop: 25, other: 30,
};
/** At most one of these in a route: nobody has dinner twice in an afternoon. */
const ONCE = new Set(["restaurant", "bar", "museum"]);
/** Streets add about a third to the straight line, and people walk about 75 m a minute (as in lib/nearby.ts). */
export const walkMinutes = (m: number) => Math.round((m * 1.3) / 75);

export interface FreeStop<P> { place: P; walk: number; stay: number }
export interface FreeRoute<P> { stops: FreeStop<P>[]; back: number; total: number }

/**
 * A walk from here through saved places and back again that fits in `minutes`: as many stops as fit, and among those
 * the least walking. Tries every order of the nearest few places, so a short route is never a poor one. Null when not
 * even one place fits.
 */
export function freeRoute<P extends Place>(places: P[], here: Here, minutes: number): FreeRoute<P> | null {
  type L = P & Here;
  const dist = (a: Here, b: Here) => walkMinutes(metres(a, b));
  const pool = places
    .filter((p): p is L => p.latitude !== null && p.longitude !== null && p.category !== "hotel")
    .map((p) => ({ p, w: dist(here, p), stay: STAY[p.category] ?? 30 }))
    .filter((x) => x.w * 2 + x.stay <= minutes)
    .sort((a, b) => a.w - b.w).slice(0, 10);
  const most = minutes >= 240 ? 5 : 4;
  let best: FreeRoute<P> | null = null, bestWalk = Infinity;
  const go = (path: typeof pool, legs: number[], used: number, walked: number) => {
    const last = path[path.length - 1];
    if (last) {
      const w = walked + last.w;
      if (!best || path.length > best.stops.length || (path.length === best.stops.length && w < bestWalk)) {
        bestWalk = w;
        best = { stops: path.map((x, i) => ({ place: x.p, walk: legs[i]!, stay: x.stay })), back: last.w, total: used + last.w };
      }
    }
    if (path.length === most) return;
    for (const x of pool) {
      if (path.includes(x) || (ONCE.has(x.p.category) && path.some((y) => y.p.category === x.p.category))) continue;
      const leg = last ? dist(last.p, x.p) : x.w;
      if (used + leg + x.stay + x.w > minutes) continue;
      go([...path, x], [...legs, leg], used + leg + x.stay, walked + leg);
    }
  };
  go([], [], 0, 0);
  return best;
}

/** Walking directions through the stops from wherever the phone is: Google Maps fills in the start by itself. */
export function walkUrl(stops: { latitude: number | null; longitude: number | null }[]) {
  const pts = stops.map((s) => `${s.latitude},${s.longitude}`);
  const destination = pts.pop();
  return `https://www.google.com/maps/dir/?api=1&destination=${destination}${pts.length ? `&waypoints=${encodeURIComponent(pts.join("|"))}` : ""}&travelmode=walking`;
}
