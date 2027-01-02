/** Place search behind one function. OpenStreetMap data: Nominatim first, Photon as fallback, with a shared cache. */
import type { Rpc } from "../repositories/rpc";
import type { Fetcher } from "./content";

export interface PlaceMatch {
  provider: "osm";
  providerPlaceId: string;
  name: string;
  category: string;
  address: string | null;
  city: string | null;
  country: string | null;
  latitude: number;
  longitude: number;
  /** The same place's other names (local, English, old), for comparing with a name written in another language. */
  names?: string[];
}

const headers = { "User-Agent": "TripOS/0.2 (https://tripos.muhsinulusoy.dev)", "Accept-Language": "en" };

function categoryFor(key: string | undefined, value: string | undefined): string {
  const v = value ?? "";
  if (["restaurant", "fast_food", "food_court"].includes(v)) return "restaurant";
  if (["cafe", "bakery", "ice_cream"].includes(v)) return "cafe";
  if (["bar", "pub", "nightclub"].includes(v)) return "bar";
  if (["hotel", "hostel", "guest_house"].includes(v)) return "hotel";
  if (["museum", "gallery"].includes(v)) return "museum";
  if (["viewpoint", "peak"].includes(v)) return "viewpoint";
  if (v === "beach") return "beach";
  if (["neighbourhood", "suburb", "quarter"].includes(v)) return "neighborhood";
  if (key === "historic" || v === "place_of_worship") return "historic";
  if (key === "natural" || ["park", "garden"].includes(v)) return "nature";
  if (key === "shop") return "shop";
  if (key === "tourism") return "attraction";
  return "other";
}

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const NAME_TAGS = ["name", "name:tr", "name:en", "name:ja", "name:ja-Latn", "name:ja_rm", "int_name", "alt_name", "official_name", "short_name", "old_name", "brand"];
function otherNames(tags: Json | null | undefined, shown: string): { names?: string[] } {
  const all = NAME_TAGS.flatMap((t) => String(tags?.[t] ?? "").split(";")).map((n) => n.trim()).filter((n) => n && n !== shown && n.length <= 120);
  return all.length ? { names: [...new Set(all)].slice(0, 8) } : {};
}

export interface GeocoderConfig {
  /** Base URLs, so a self-hosted or paid Nominatim/Photon-compatible service is a settings change. "off" turns one off. */
  nominatimUrl?: string;
  photonUrl?: string;
  /** Shared cache and one request gap for every user together (see database/migrations/0009_geocoder_cache.sql). */
  store?: GeocoderStore | null;
  pause?: (ms: number) => Promise<void>;
}

export interface GeocoderStore {
  get(query: string): Promise<PlaceMatch[] | null>;
  put(query: string, results: PlaceMatch[]): Promise<void>;
  /** Milliseconds to wait before calling, or -1 to skip this provider for now. */
  slot(provider: Provider, gapMs: number, maxWaitMs: number): Promise<number>;
  pauseProvider(provider: Provider, seconds: number): Promise<void>;
}

type Provider = "nominatim" | "photon";

/** Nominatim's policy: one request a second for the whole app. Photon asks for fair use, so we keep to two. */
const GAP_MS: Record<Provider, number> = { nominatim: 1100, photon: 500 };
/** Longest a search waits in the queue for one provider before it tries the next. */
const MAX_WAIT_MS = 6000;
/** How long a provider rests for everyone after it refuses us. */
const REFUSED_PAUSE_S = 600;

class Refused extends Error {}

/** A box to search inside, around a place already found (south, west, north, east in degrees). */
export interface Area { south: number; west: number; north: number; east: number }

/** A box of about km kilometres each way around a point. */
export function areaAround(lat: number, lon: number, km: number): Area {
  const dLat = km / 111;
  const dLon = km / (111 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  return { south: lat - dLat, west: lon - dLon, north: lat + dLat, east: lon + dLon };
}

async function nominatim(fetcher: Fetcher, base: string, q: string, area?: Area): Promise<PlaceMatch[]> {
  const box = area ? `&viewbox=${area.west},${area.north},${area.east},${area.south}&bounded=1` : "";
  const url = `${base}/search?format=jsonv2&addressdetails=1&namedetails=1&limit=${area ? 8 : 4}&q=${encodeURIComponent(q)}${box}`;
  const res = await fetcher(url, { headers, signal: AbortSignal.timeout(6000) });
  if (res.status === 403 || res.status === 429) throw new Refused(`nominatim ${res.status}`);
  if (!res.ok) throw new Error(`nominatim ${res.status}`);
  return ((await res.json()) as Json[]).map((r) => ({
    provider: "osm",
    providerPlaceId: `${String(r.osm_type ?? "x")[0]!.toUpperCase()}${r.osm_id}`,
    name: r.name || String(r.display_name).split(",")[0]!,
    category: categoryFor(r.category, r.type),
    address: r.display_name ?? null,
    city: r.address?.city ?? r.address?.town ?? r.address?.village ?? r.address?.province ?? null,
    country: r.address?.country ?? null,
    latitude: Number(r.lat),
    longitude: Number(r.lon),
    ...otherNames(r.namedetails, r.name || ""),
  }));
}

/** The city and country of a point. Null when nothing is known there or the service doesn't answer: it's only a detail. */
export async function whereIs(fetcher: Fetcher, lat: number, lon: number, config: GeocoderConfig = {}): Promise<{ city: string | null; country: string | null; address: string | null } | null> {
  const url = base(config.nominatimUrl, "https://nominatim.openstreetmap.org");
  if (url === "off") return null;
  const pause = config.pause ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  // To about 100 m, so that pins side by side are one question.
  const key = `reverse ${lat.toFixed(3)},${lon.toFixed(3)}`;
  const pick = (m: PlaceMatch | undefined) => (m ? { city: m.city, country: m.country, address: m.address } : null);
  try {
    const cached = await config.store?.get(key);
    if (cached) return pick(cached[0]);
    const wait = (await config.store?.slot("nominatim", GAP_MS.nominatim, MAX_WAIT_MS)) ?? 0;
    if (wait < 0) return null;
    if (wait > 0) await pause(wait);
    const res = await fetcher(`${url}/reverse?format=jsonv2&addressdetails=1&zoom=16&lat=${lat}&lon=${lon}`, { headers, signal: AbortSignal.timeout(6000) });
    if (res.status === 403 || res.status === 429) { await config.store?.pauseProvider("nominatim", REFUSED_PAUSE_S); return null; }
    if (!res.ok) return null;
    const r = (await res.json()) as Json;
    const found: PlaceMatch[] = r.address ? [{
      provider: "osm", providerPlaceId: key, name: key, category: "other", address: r.display_name ?? null,
      city: r.address.city ?? r.address.town ?? r.address.village ?? r.address.province ?? null, country: r.address.country ?? null, latitude: lat, longitude: lon,
    }] : [];
    await config.store?.put(key, found);
    return pick(found[0]);
  } catch (err) {
    console.error("reverse lookup failed", err);
    return null;
  }
}

async function photon(fetcher: Fetcher, base: string, q: string, area?: Area): Promise<PlaceMatch[]> {
  const box = area ? `&bbox=${area.west},${area.south},${area.east},${area.north}` : "";
  const res = await fetcher(`${base}/api/?limit=${area ? 8 : 4}&lang=en&q=${encodeURIComponent(q)}${box}`, { headers, signal: AbortSignal.timeout(6000) });
  if (res.status === 403 || res.status === 429) throw new Refused(`photon ${res.status}`);
  if (!res.ok) throw new Error(`photon ${res.status}`);
  const data = (await res.json()) as { features?: Json[] };
  return (data.features ?? []).filter((f) => f.properties?.name && f.geometry?.coordinates).map((f) => {
    const p = f.properties as Json;
    return {
      provider: "osm",
      providerPlaceId: `${p.osm_type}${p.osm_id}`,
      name: p.name,
      category: categoryFor(p.osm_key, p.osm_value),
      address: [p.street, p.district, p.city, p.country].filter(Boolean).join(", ") || null,
      city: p.city ?? p.state ?? null,
      country: p.country ?? null,
      latitude: Number(f.geometry.coordinates[1]),
      longitude: Number(f.geometry.coordinates[0]),
    };
  });
}

const inside = (m: PlaceMatch, a: Area) => m.latitude >= a.south && m.latitude <= a.north && m.longitude >= a.west && m.longitude <= a.east;

/** The cache key: the same search typed with other spacing or capitals is the same search. */
export const cacheKey = (q: string) => q.normalize("NFC").toLocaleLowerCase("en").replace(/\s+/g, " ").trim().slice(0, 300);

const base = (url: string | undefined, fallback: string) => (url === undefined || url === "" ? fallback : url).replace(/\/+$/, "");

/** Returns [] when nothing matches and throws only when every provider is unreachable. With area, only places inside it. */
export async function searchPlaces(fetcher: Fetcher, q: string, config: GeocoderConfig = {}, area?: Area): Promise<PlaceMatch[]> {
  const { store } = config;
  const pause = config.pause ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const r3 = (n: number) => n.toFixed(3);
  const key = cacheKey(q) + (area ? ` @${r3(area.south)},${r3(area.west)},${r3(area.north)},${r3(area.east)}` : "");
  if (store) {
    const cached = await store.get(key).catch((err) => { console.error("geocoder cache read failed", err); return null; });
    if (cached) return cached;
  }
  const providers: [Provider, string, typeof nominatim][] = [
    ["nominatim", base(config.nominatimUrl, "https://nominatim.openstreetmap.org"), nominatim],
    ["photon", base(config.photonUrl, "https://photon.komoot.io"), photon],
  ];
  let empty = false;
  let lastError: unknown = new Error("no geocoder available");
  for (const [name, url, call] of providers) {
    if (url === "off") continue;
    if (store) {
      const wait = await store.slot(name, GAP_MS[name], MAX_WAIT_MS).catch((err) => { console.error("geocoder slot failed", err); return 0; });
      if (wait < 0) { lastError = new Error(`${name} busy`); continue; }
      if (wait > 0) await pause(wait);
    }
    try {
      const found = (await call(fetcher, url, q, area)).filter((m) => !area || inside(m, area));
      if (found.length) {
        await store?.put(key, found).catch((err) => console.error("geocoder cache write failed", err));
        return found;
      }
      empty = true;
    } catch (err) {
      console.error(`${name} failed`, err);
      lastError = err;
      if (err instanceof Refused) await store?.pauseProvider(name, REFUSED_PAUSE_S).catch(() => {});
    }
  }
  if (empty) {
    await store?.put(key, []).catch((err) => console.error("geocoder cache write failed", err));
    return [];
  }
  throw lastError;
}

/** The shared store, through the database functions in migration 0009. Null when the secret isn't set. */
export function databaseGeocoderStore(rpc: Rpc, secret: string | undefined): GeocoderStore | null {
  if (!secret) return null;
  return {
    get: (query) => rpc<PlaceMatch[] | null>("geocoder_cache_get", { p_secret: secret, p_query: query }),
    put: async (query, results) => { await rpc("geocoder_cache_put", { p_secret: secret, p_query: query, p_results: results }); },
    slot: (provider, gapMs, maxWaitMs) => rpc<number>("geocoder_take_slot", { p_secret: secret, p_provider: provider, p_gap_ms: gapMs, p_max_wait_ms: maxWaitMs }),
    pauseProvider: async (provider, seconds) => { await rpc("geocoder_pause", { p_secret: secret, p_provider: provider, p_seconds: seconds }); },
  };
}
