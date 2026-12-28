// Date and label helpers. Written without Intl so they behave the same on every Android version.
const MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
const WEEKDAYS = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
const utc = (s: string) => new Date(s + "T00:00:00Z");
const d = (s: string) => { const x = utc(s); return `${x.getUTCDate()} ${MONTHS[x.getUTCMonth()]}`; };

export const shortDate = d;
export const dateRange = (a: string | null, b: string | null) =>
  a && b ? (a === b ? d(a) : `${d(a)} – ${d(b)}`) : a ? d(a) : "Tarih yok";
/** "3 yer": Turkish keeps the noun singular after a number. */
export const plural = (n: number, one: string) => `${n} ${one}`;
export const categoryLabel: Record<string, string> = {
  restaurant: "Restoran", cafe: "Kafe", bar: "Bar", hotel: "Otel", museum: "Müze", historic: "Tarihi yer", nature: "Doğa",
  neighborhood: "Semt", viewpoint: "Manzara", beach: "Plaj", attraction: "Gezilecek yer", shop: "Mağaza", other: "Yer",
};

/** Calendar parts of a YYYY-MM-DD date, for date tiles. */
export function dateParts(s: string) {
  const x = utc(s);
  return { month: MONTHS[x.getUTCMonth()]!.toLocaleUpperCase("tr"), day: x.getUTCDate(), weekday: WEEKDAYS[x.getUTCDay()]! };
}

/** A local Date as YYYY-MM-DD (the date the person picked, not shifted by time zone). */
export const isoDate = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
export const fromIso = (s: string) => { const [y, m, day] = s.split("-").map(Number); return new Date(y!, m! - 1, day!); };

export const todayIso = () => isoDate(new Date());
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86_400_000);

/** "12 gün sonra", "Yarın", "Şu an sürüyor", "Geçti" for a trip. */
export function tripTiming(startsOn: string | null, endsOn: string | null): { label: string; state: "upcoming" | "now" | "past" | "undated" } {
  const today = todayIso();
  if (!startsOn) return endsOn && endsOn < today ? { label: "Geçti", state: "past" } : { label: "Tarih yok", state: "undated" };
  const end = endsOn ?? startsOn;
  if (end < today) return { label: "Geçti", state: "past" };
  if (startsOn <= today) return { label: "Şu an sürüyor", state: "now" };
  const n = daysBetween(today, startsOn);
  return { label: n === 1 ? "Yarın" : n < 60 ? `${n} gün sonra` : `${Math.round(n / 30)} ay sonra`, state: "upcoming" };
}

export function timeAgo(iso: string) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "az önce";
  const units: [number, string][] = [[60, "dk"], [24, "sa"], [7, "gün"], [4.35, "hf"], [12, "ay"]];
  let v = s / 60;
  for (const [n, unit] of units) {
    if (v < n) return `${Math.round(v)} ${unit} önce`;
    v /= n;
  }
  return `${Math.round(v)} yıl önce`;
}

export const platformName: Record<string, string> = {
  tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube", facebook: "Facebook", x: "X", twitter: "X",
  pinterest: "Pinterest", reddit: "Reddit", google_maps: "Google Maps", article: "Makale", web: "Web", other: "Not", text: "Metin", link: "Web bağlantısı",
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

/** The server names everyone's default collection "Saved"; show it in Turkish. */
export const collectionName = (title: string) => (title === "Saved" ? "Kaydedilenler" : title);

/** Shared text as a person reads it: without the section labels the phone adds for the server ("[Said in the video]"). */
export const readableShared = (text: string) =>
  text.split("\n").filter((l) => !/^\[(Said|On screen) in the video\]$/.test(l.trim())).join("\n").replace(/\n{3,}/g, "\n\n").trim();

/** A collection's description without web addresses: links to its programmes are for the guest page. */
export const withoutLinks = (text: string) => text.replace(/https?:\/\/\S+/g, "").trim();
