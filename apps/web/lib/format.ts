const day = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", timeZone: "UTC" });
const d = (s: string) => day.format(new Date(s + "T00:00:00Z"));
export const dateRange = (a: string | null, b: string | null) =>
  a && b ? (a === b ? d(a) : `${d(a)} – ${d(b)}`) : a ? d(a) : "Dates not set";
export const shortDate = d;
export const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
export const categoryLabel: Record<string, string> = {
  restaurant: "Restaurant", cafe: "Café", bar: "Bar", hotel: "Hotel", museum: "Museum", historic: "Historic", nature: "Nature",
  neighborhood: "Neighborhood", viewpoint: "Viewpoint", beach: "Beach", attraction: "Attraction", shop: "Shop", other: "Place",
};

/** Calendar parts of a YYYY-MM-DD date, for date tiles. */
export function dateParts(s: string) {
  const dt = new Date(s + "T00:00:00Z");
  return {
    month: dt.toLocaleString("en", { month: "short", timeZone: "UTC" }).toUpperCase(),
    day: dt.getUTCDate(),
    weekday: dt.toLocaleString("en", { weekday: "short", timeZone: "UTC" }),
  };
}

const todayIso = () => new Date().toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86_400_000);

/** "In 12 days", "Tomorrow", "Happening now", "Ended 3 days ago" for a trip. */
export function tripTiming(startsOn: string | null, endsOn: string | null): { label: string; state: "upcoming" | "now" | "past" | "undated" } {
  const today = todayIso();
  if (!startsOn) return endsOn && endsOn < today ? { label: "Past", state: "past" } : { label: "No dates yet", state: "undated" };
  const end = endsOn ?? startsOn;
  if (end < today) return { label: "Past", state: "past" };
  if (startsOn <= today) return { label: "Happening now", state: "now" };
  const n = daysBetween(today, startsOn);
  return { label: n === 1 ? "Tomorrow" : n < 60 ? `In ${n} days` : `In ${Math.round(n / 30)} months`, state: "upcoming" };
}

const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto", style: "short" });
export function timeAgo(iso: string) {
  const s = (Date.parse(iso) - Date.now()) / 1000;
  const steps: [number, Intl.RelativeTimeFormatUnit][] = [[60, "second"], [60, "minute"], [24, "hour"], [7, "day"], [4.35, "week"], [12, "month"]];
  let v = s;
  for (const [n, unit] of steps) {
    if (Math.abs(v) < n) return unit === "second" ? "just now" : rtf.format(Math.round(v), unit);
    v /= n;
  }
  return rtf.format(Math.round(v), "year");
}

export const platformLabel: Record<string, string> = {
  tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube", facebook: "Facebook", x: "X", twitter: "X",
  pinterest: "Pinterest", reddit: "Reddit", google_maps: "Google Maps", article: "Article", web: "Web", other: "Note",
};

/** Guesses the source of a pasted link, for the composer's live label. */
export function detectPlatform(text: string): string | null {
  const url = /https?:\/\/[^\s<>"]+/.exec(text)?.[0];
  if (!url) return text.trim() ? "text" : null;
  let host = "";
  try { host = new URL(url).hostname.replace(/^www\./, ""); } catch { return "link"; }
  if (/(^|\.)tiktok\.com$/.test(host)) return "tiktok";
  if (/(^|\.)instagram\.com$/.test(host)) return "instagram";
  if (/(^|\.)(youtube\.com|youtu\.be)$/.test(host)) return "youtube";
  if (/(^|\.)(x\.com|twitter\.com)$/.test(host)) return "x";
  if (/(^|\.)facebook\.com$/.test(host)) return "facebook";
  if (/(^|\.)pinterest\./.test(host)) return "pinterest";
  if (/(^|\.)reddit\.com$/.test(host)) return "reddit";
  if (/^(maps\.app\.goo\.gl|goo\.gl)$/.test(host) || /google\.[a-z.]+$/.test(host) && url.includes("/maps")) return "google_maps";
  return "link";
}

/** Google Maps links: one place, or a day's stops in order. Opening them needs no account. */
export function mapsPlaceUrl(p: { name: string; latitude: number | null; longitude: number | null; address?: string | null }) {
  const q = p.latitude !== null && p.longitude !== null ? `${p.latitude},${p.longitude}` : [p.name, p.address].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}
export function mapsRouteUrl(stops: { latitude: number | null; longitude: number | null }[]) {
  const pts = stops.filter((s) => s.latitude !== null && s.longitude !== null).map((s) => `${s.latitude},${s.longitude}`);
  if (pts.length < 2) return null;
  const [origin, ...rest] = pts;
  const destination = rest.pop()!;
  const waypoints = rest.slice(0, 8).join("|");
  return `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}${waypoints ? `&waypoints=${encodeURIComponent(waypoints)}` : ""}&travelmode=walking`;
}

/** Directions to one place in the phone's own maps app: Apple Maps on iPhone and iPad, Google Maps elsewhere. */
export function directionsUrl(p: { name: string; latitude: number | null; longitude: number | null; address?: string | null }) {
  const to = encodeURIComponent(p.latitude !== null && p.longitude !== null ? `${p.latitude},${p.longitude}` : [p.name, p.address].filter(Boolean).join(", "));
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  // iPads can report themselves as a Mac; only they have a touch screen.
  const apple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  return apple ? `https://maps.apple.com/?daddr=${to}` : `https://www.google.com/maps/dir/?api=1&destination=${to}`;
}
