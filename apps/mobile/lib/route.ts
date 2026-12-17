/** Straight-line distance in metres between two points (haversine). */
export function metres(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const r = 6371000, rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad, dLon = (b.longitude - a.longitude) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(h)));
}

type Stop = { itemId: string; latitude: number | null; longitude: number | null };
const located = (s: Stop): s is Stop & { latitude: number; longitude: number } => s.latitude !== null && s.longitude !== null;

/** Total straight-line distance between consecutive stops that have a location. */
export function pathLength(stops: Stop[]): number {
  const pts = stops.filter(located);
  let sum = 0;
  for (let i = 1; i < pts.length; i++) sum += metres(pts[i - 1]!, pts[i]!);
  return sum;
}

/**
 * A shorter order for a day: keeps the first stop, then always goes to the nearest unvisited one,
 * then improves it with 2-opt. Stops without a location keep their place at the end.
 * Returns null when it wouldn't save at least 10% (and 300 m) of walking.
 */
export function bestOrder<S extends Stop>(stops: S[]): S[] | null {
  type L = S & { latitude: number; longitude: number };
  const pts = stops.filter(located) as L[];
  if (pts.length < 3) return null;
  const rest = pts.slice(1);
  const order = [pts[0]!];
  while (rest.length) {
    const last = order[order.length - 1]!;
    let k = 0;
    for (let i = 1; i < rest.length; i++) if (metres(last, rest[i]!) < metres(last, rest[k]!)) k = i;
    order.push(rest.splice(k, 1)[0]!);
  }
  for (let improved = true, guard = 0; improved && guard < 50; guard++) {
    improved = false;
    for (let i = 1; i < order.length - 1; i++) {
      for (let j = i + 1; j < order.length; j++) {
        const a = order[i - 1]!, b = order[i]!, c = order[j]!, d = order[j + 1];
        const before = metres(a, b) + (d ? metres(c, d) : 0);
        const after = metres(a, c) + (d ? metres(b, d) : 0);
        if (after < before - 1) { order.splice(i, j - i + 1, ...order.slice(i, j + 1).reverse()); improved = true; }
      }
    }
  }
  const now = pathLength(stops), next = pathLength(order);
  if (now - next < Math.max(300, now * 0.1)) return null;
  return [...order, ...stops.filter((s) => !located(s))];
}

export const distanceLabel = (m: number) => (m < 950 ? `${Math.round(m / 50) * 50} m` : `${(m / 1000).toFixed(m < 9500 ? 1 : 0)} km`);
export const minutesLabel = (n: number) => (n < 60 ? `${n} min` : n % 60 ? `${Math.floor(n / 60)} h ${n % 60} min` : `${n / 60} h`);
