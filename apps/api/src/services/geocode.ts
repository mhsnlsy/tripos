/** Place search behind one function. OpenStreetMap data: Nominatim first, Photon as fallback. */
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

async function nominatim(fetcher: Fetcher, q: string): Promise<PlaceMatch[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=4&q=${encodeURIComponent(q)}`;
  const res = await fetcher(url, { headers, signal: AbortSignal.timeout(6000) });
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
  }));
}

async function photon(fetcher: Fetcher, q: string): Promise<PlaceMatch[]> {
  const res = await fetcher(`https://photon.komoot.io/api/?limit=4&lang=en&q=${encodeURIComponent(q)}`, { headers, signal: AbortSignal.timeout(6000) });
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

/** Returns [] when nothing matches and throws only when both providers are unreachable. */
export async function searchPlaces(fetcher: Fetcher, q: string): Promise<PlaceMatch[]> {
  let primary: PlaceMatch[] | null = null;
  try {
    primary = await nominatim(fetcher, q);
    if (primary.length) return primary;
  } catch (err) {
    console.error("nominatim failed", err);
  }
  try {
    return await photon(fetcher, q);
  } catch (err) {
    if (primary) return primary;
    throw err;
  }
}
