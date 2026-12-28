import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { byDay } from "../src/services/weather";

const hour = (time: string, mm: number, t = 10) => ({ time, data: { instant: { details: { air_temperature: t } }, next_1_hours: { details: { precipitation_amount: mm } } } });
const day = (date: string, mm: number, t = 10) => Array.from({ length: 24 }, (_, h) => hour(`${date}T${String(h).padStart(2, "0")}:00:00Z`, mm, t + (h === 12 ? 4 : 0)));

describe("daily weather", () => {
  it("adds up daytime rain in the phone's own time zone", () => {
    // 06:00Z is 09:00 in Istanbul: the first hour that counts. 05:00Z and 18:00Z (21:00) don't.
    const series = day("2027-01-02", 0).map((s) => (["05", "06", "18"].includes(s.time.slice(11, 13)) ? hour(s.time, 2) : s));
    expect(byDay(series, 180)[0]).toEqual({ date: "2027-01-02", rainMm: 2, maxC: 14 });
  });
  it("spreads six-hour steps and leaves out days it only sees part of", () => {
    const six = (time: string, mm: number) => ({ time, data: { instant: { details: { air_temperature: 5 } }, next_6_hours: { details: { precipitation_amount: mm } } } });
    expect(byDay([six("2027-01-03T06:00:00Z", 6), six("2027-01-03T12:00:00Z", 0), six("2027-01-03T18:00:00Z", 4)], 0))
      .toEqual([{ date: "2027-01-03", rainMm: 5, maxC: 5 }]);
    expect(byDay([hour("2027-01-04T10:00:00Z", 1)], 0)).toEqual([]);
  });
});

describe("GET /v1/weather", () => {
  const seen: string[] = [];
  const app = (ok = true) => createApp({ fetcher: async (u) => { seen.push(String(u)); return new Response(JSON.stringify({ properties: { timeseries: day("2027-01-02", 0.5) } }), { status: ok ? 200 : 503 }); } });
  it("answers without an account and asks only for a rounded position", async () => {
    const res = await app().request("/v1/weather?lat=41.02237&lon=28.97721&offset=180", {}, { SUPABASE_URL: "https://test.supabase.co" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ credit: "MET Norway", days: [{ date: "2027-01-02", rainMm: 6 }] });
    expect(seen.at(-1)).toContain("lat=41.0&lon=29.0");
  });
  it("refuses a bad position and says so when the forecast is down", async () => {
    expect((await app().request("/v1/weather?lat=141&lon=2", {}, { SUPABASE_URL: "https://test.supabase.co" })).status).toBe(400);
    expect((await app().request("/v1/weather?lon=2", {}, { SUPABASE_URL: "https://test.supabase.co" })).status).toBe(400);
    expect((await app(false).request("/v1/weather?lat=41&lon=29", {}, { SUPABASE_URL: "https://test.supabase.co" })).status).toBe(503);
  });
});
