// Date and label helpers. Written without Intl so they behave the same on every Android version.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const utc = (s: string) => new Date(s + "T00:00:00Z");
const d = (s: string) => { const x = utc(s); return `${x.getUTCDate()} ${MONTHS[x.getUTCMonth()]}`; };

export const shortDate = d;
export const dateRange = (a: string | null, b: string | null) =>
  a && b ? (a === b ? d(a) : `${d(a)} – ${d(b)}`) : a ? d(a) : "Dates not set";
export const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
export const categoryLabel: Record<string, string> = {
  restaurant: "Restaurant", cafe: "Café", bar: "Bar", hotel: "Hotel", museum: "Museum", historic: "Historic", nature: "Nature",
  neighborhood: "Neighborhood", viewpoint: "Viewpoint", beach: "Beach", attraction: "Attraction", shop: "Shop", other: "Place",
};

/** Calendar parts of a YYYY-MM-DD date, for date tiles. */
export function dateParts(s: string) {
  const x = utc(s);
  return { month: MONTHS[x.getUTCMonth()]!.toUpperCase(), day: x.getUTCDate(), weekday: WEEKDAYS[x.getUTCDay()]! };
}

/** A local Date as YYYY-MM-DD (the date the person picked, not shifted by time zone). */
export const isoDate = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
export const fromIso = (s: string) => { const [y, m, day] = s.split("-").map(Number); return new Date(y!, m! - 1, day!); };

const todayIso = () => isoDate(new Date());
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86_400_000);

/** "In 12 days", "Tomorrow", "Happening now", "Past" for a trip. */
export function tripTiming(startsOn: string | null, endsOn: string | null): { label: string; state: "upcoming" | "now" | "past" | "undated" } {
  const today = todayIso();
  if (!startsOn) return endsOn && endsOn < today ? { label: "Past", state: "past" } : { label: "No dates yet", state: "undated" };
  const end = endsOn ?? startsOn;
  if (end < today) return { label: "Past", state: "past" };
  if (startsOn <= today) return { label: "Happening now", state: "now" };
  const n = daysBetween(today, startsOn);
  return { label: n === 1 ? "Tomorrow" : n < 60 ? `In ${n} days` : `In ${Math.round(n / 30)} months`, state: "upcoming" };
}

export function timeAgo(iso: string) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "just now";
  const units: [number, string][] = [[60, "min"], [24, "hr"], [7, "day"], [4.35, "wk"], [12, "mo"]];
  let v = s / 60;
  for (const [n, unit] of units) {
    if (v < n) { const r = Math.round(v); return `${r} ${unit}${r === 1 || unit === "min" || unit === "hr" ? "" : "s"} ago`; }
    v /= n;
  }
  const r = Math.round(v);
  return `${r} yr${r === 1 ? "" : "s"} ago`;
}

export const platformName: Record<string, string> = {
  tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube", facebook: "Facebook", x: "X", twitter: "X",
  pinterest: "Pinterest", reddit: "Reddit", google_maps: "Google Maps", article: "Article", web: "Web", other: "Note", text: "Text", link: "Web link",
};

/** Guesses the source of a pasted link, for the composer's live label. */
export function detectPlatform(text: string): string | null {
  const url = /https?:\/\/[^\s<>"]+/.exec(text)?.[0];
  if (!url) return text.trim() ? "text" : null;
  const host = /^https?:\/\/([^/?#:]+)/i.exec(url)?.[1]?.toLowerCase().replace(/^www\./, "") ?? "";
  if (!host) return "link";
  if (/(^|\.)tiktok\.com$/.test(host)) return "tiktok";
  if (/(^|\.)instagram\.com$/.test(host)) return "instagram";
  if (/(^|\.)(youtube\.com|youtu\.be)$/.test(host)) return "youtube";
  if (/(^|\.)(x\.com|twitter\.com)$/.test(host)) return "x";
  if (/(^|\.)facebook\.com$/.test(host)) return "facebook";
  if (/(^|\.)pinterest\./.test(host)) return "pinterest";
  if (/(^|\.)reddit\.com$/.test(host)) return "reddit";
  if (/^(maps\.app\.goo\.gl|goo\.gl)$/.test(host) || (/google\.[a-z.]+$/.test(host) && url.includes("/maps"))) return "google_maps";
  return "link";
}
export const hostOf = (url: string) => /^https?:\/\/([^/?#:]+)/i.exec(url)?.[1]?.replace(/^www\./, "") ?? url;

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
