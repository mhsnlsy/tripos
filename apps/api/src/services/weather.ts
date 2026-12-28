import type { Fetcher } from "./content";

/** One local calendar day: rain or melted snow between 09:00 and 21:00, and the highest temperature in those hours. */
export interface DayWeather { date: string; rainMm: number; maxC: number | null }

interface Step {
  time: string;
  data: {
    instant?: { details?: { air_temperature?: number } };
    next_1_hours?: { details?: { precipitation_amount?: number } };
    next_6_hours?: { details?: { precipitation_amount?: number } };
  };
}

const FROM = 9, TO = 21;

/**
 * Daily daytime weather from MET Norway's Locationforecast (NLOD 2.0 / CC BY 4.0, credit "MET Norway"). Their terms ask
 * apps to go through a server of their own that names itself, caches, and stays under 20 requests a second in all.
 * Coordinates are rounded to 0.1° (about 10 km): enough for a day's rain, and nearby people share one cached answer.
 */
export async function dailyWeather(fetcher: Fetcher, lat: number, lon: number, offsetMinutes: number): Promise<DayWeather[]> {
  const url = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat.toFixed(1)}&lon=${lon.toFixed(1)}`;
  const res = await fetcher(url, {
    headers: { "User-Agent": "TripOS/0.2 (https://tripos.muhsinulusoy.dev)", Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
    // Cloudflare keeps the answer for an hour, longer than MET Norway's own half-hour expiry.
    cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": 3600, "400-599": 0 } },
  } as RequestInit);
  if (!res.ok) throw new Error(`weather answered ${res.status}`);
  const series = ((await res.json()) as { properties?: { timeseries?: Step[] } }).properties?.timeseries ?? [];
  return byDay(series, offsetMinutes);
}

/** Adds up the steps that start in the local daytime. Days the forecast covers only in part are left out. */
export function byDay(series: Step[], offsetMinutes: number): DayWeather[] {
  const days = new Map<string, { rain: number; hours: number; max: number | null }>();
  for (const s of series) {
    const one = s.data.next_1_hours?.details?.precipitation_amount;
    const six = s.data.next_6_hours?.details?.precipitation_amount;
    const span = one !== undefined ? 1 : six !== undefined ? 6 : 0;
    if (!span) continue;
    const local = new Date(Date.parse(s.time) + offsetMinutes * 60_000);
    const hour = local.getUTCHours();
    // The part of the step that falls in the daytime; a six-hour amount is taken as spread evenly.
    const inside = Math.min(TO, hour + span) - Math.max(FROM, hour);
    if (inside <= 0) continue;
    const key = local.toISOString().slice(0, 10);
    const d = days.get(key) ?? { rain: 0, hours: 0, max: null };
    d.rain += ((one ?? six)! * inside) / span;
    d.hours += inside;
    const t = s.data.instant?.details?.air_temperature;
    if (t !== undefined && hour >= FROM) d.max = d.max === null ? t : Math.max(d.max, t);
    days.set(key, d);
  }
  return [...days.entries()].filter(([, d]) => d.hours >= (TO - FROM) / 2)
    .map(([date, d]) => ({ date, rainMm: Math.round(d.rain * 10) / 10, maxC: d.max === null ? null : Math.round(d.max) }));
}
