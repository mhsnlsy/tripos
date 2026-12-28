import { describe, expect, it } from "vitest";
import { freeRoute, walkUrl } from "../../mobile/lib/free-time";
import { senderOf } from "../../mobile/lib/sender";

const here = { latitude: 41.0222, longitude: 28.9772 };
const place = (id: string, category: string, north = 0, east = 0) =>
  ({ id, category, latitude: here.latitude + north / 111_000 as number | null, longitude: here.longitude + east / 84_000 });

describe("a route for the time you have", () => {
  it("fits the time, the way back included, and takes as many places as fit", () => {
    const r = freeRoute([place("cafe", "cafe", 200), place("view", "viewpoint", 400), place("old", "historic", 600), place("far", "museum", 9000)], here, 120)!;
    expect(r.stops.map((s) => s.place.id).sort()).toEqual(["cafe", "old", "view"]);
    expect(r.total).toBeLessThanOrEqual(120);
    expect(r.total).toBe(r.back + r.stops.reduce((n, s) => n + s.walk + s.stay, 0));
  });
  it("walks the short way round", () => {
    const r = freeRoute([place("b", "viewpoint", 800), place("a", "viewpoint", 400), place("c", "viewpoint", 1200)], here, 180)!;
    expect(["a,b,c", "c,b,a"]).toContain(r.stops.map((s) => s.place.id).join());
  });
  it("never plans two meals, a hotel, or a place without a position", () => {
    const r = freeRoute([place("r1", "restaurant", 100), place("r2", "restaurant", 150), place("h", "hotel", 10), { ...place("x", "cafe"), latitude: null }], here, 300)!;
    expect(r.stops.map((s) => s.place.id)).toEqual(["r1"]);
  });
  it("says when nothing fits", () => expect(freeRoute([place("far", "cafe", 9000)], here, 60)).toBeNull());
  it("stays quick with a big library", () => {
    const many = Array.from({ length: 300 }, (_, i) => place(`p${i}`, "shop", (i % 20) * 40, Math.floor(i / 20) * 40));
    const t = Date.now();
    expect(freeRoute(many, here, 300)!.stops).toHaveLength(5);
    expect(Date.now() - t).toBeLessThan(1500);
  });
  it("opens directions from wherever the phone is", () => {
    expect(walkUrl([place("a", "cafe"), place("b", "cafe", 111)])).toMatch(/destination=41\.023[\d]*,28\.9772&waypoints=41\.0222%2C28\.9772&travelmode=walking$/);
  });
});

describe("whose tip it is", () => {
  it("reads the sender of messages copied from a chat", () => {
    expect(senderOf("[19:20, 28.12.2026] Ayşe: Karaköy Güllüoğlu'na git\n[19:21, 28.12.2026] Ayşe: baklava şart")).toBe("Ayşe");
    expect(senderOf("[12/28, 7:20 PM] Can Demir: Namlı Gurme")).toBe("Can Demir");
  });
  it("doesn't guess", () => {
    expect(senderOf("[19:20, 28.12.2026] Ayşe: a\n[19:21, 28.12.2026] Can: b")).toBeNull();
    expect(senderOf("Ana’nın Lizbon önerileri: Time Out Market")).toBeNull();
    expect(senderOf("[19:20, 28.12.2026] +90 555 000 00 00: Namlı Gurme")).toBeNull();
  });
});
