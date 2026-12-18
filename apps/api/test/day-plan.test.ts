import { describe, expect, it } from "vitest";
import { baseName, describeDays, planDays } from "../../mobile/lib/plan";

// Ten real places from a Japan trip: four in Tokyo (two wards), three in Kyoto, three in Osaka.
const raw: [string, string, string, number, number][] = [
  ["Shibuya Scramble Crossing", "Shibuya Scramble Crossing, Jingu-dori Street, Jinnan 1, Jinnan, Shibuya, Tokyo, 150-0041, Japan", "Shibuya", 35.6594951, 139.7004982],
  ["Fushimi Inari Shrine", "Fushimi Inari Shrine, Fukakusa-Kaidoguchicho, Fushimi Ward, Kyoto, Kyoto Prefecture, 612-0807, Japan", "Kyoto", 34.9672545, 135.7737731],
  ["Ichiran", "Ichiran, 7, Jinnan 1, Jinnan, Shibuya, Tokyo, 150-0041, Japan", "Shibuya", 35.6611293, 139.7009878],
  ["Universal Studios Japan", "Universal Studios Japan, Konohana Ward, Osaka, Osaka Prefecture, Japan", "Osaka", 34.6656393, 135.4324527],
  ["Meiji Jingu", "Meiji Jingu Main Shrine, 1, Yoyogi Kamizono-chō, Shibuya, Tokyo, 151-8557, Japan", "Shibuya", 35.6748417, 139.6996266],
  ["Kinkaku-ji", "Kinkaku-ji, Kinkakuji-chō, Kita Ward, Kyoto, Kyoto Prefecture, 603-8361, Japan", "Kyoto", 35.0395293, 135.7295373],
  ["Dōtonbori", "Dōtonbori, Dotonbori 1, Chūō Ward, Osaka, Osaka Prefecture, 542-0071, Japan", "Osaka", 34.6690306, 135.5015715],
  ["Tsukiji Outer Market", "Tsukiji Outer Market, Tsukiji 2, Tsukiji, Chuo, Tokyo, 104-0045, Japan", "Chuo", 35.6653884, 139.7704732],
  ["Arashiyama Bamboo Grove", "Arashiyama Bamboo Grove, Saga-Nonomiyachō, Ukyō Ward, Kyoto, Kyoto Prefecture, 616-0000, Japan", "Kyoto", 35.0167419, 135.6711482],
  ["Osaka Castle", "Osaka Castle, Osakajo, Chūō Ward, Osaka, Osaka Prefecture, 540-0002, Japan", "Osaka", 34.6871828, 135.5253958],
];
const stops = raw.map(([name, address, city, latitude, longitude], i) => ({ itemId: `i${i}`, id: `p${i}`, name, address, city, latitude, longitude }));
const cityOf = (name: string) => raw.find((r) => r[0] === name)![1].includes("Tokyo") ? "Tokyo" : raw.find((r) => r[0] === name)![1].includes("Kyoto") ? "Kyoto" : "Osaka";

describe("planDays", () => {
  it("uses every day of a 16-day trip and keeps each city's days together", () => {
    const plan = planDays(stops, 16);
    expect(plan).toHaveLength(16);
    expect(plan.flat()).toHaveLength(10);
    const order = plan.flat().map((s) => cityOf(s.name));
    expect([...new Set(order)]).toEqual(["Tokyo", "Kyoto", "Osaka"]);
    expect(Math.max(...plan.map((d) => d.length))).toBeLessThanOrEqual(3);
    expect(plan.filter((d) => d.length).length).toBeGreaterThan(3);
  });

  it("keeps places a few hundred metres apart on the same day", () => {
    const day = planDays(stops, 16).find((d) => d.some((s) => s.name === "Ichiran"))!;
    expect(day.map((s) => s.name)).toContain("Shibuya Scramble Crossing");
  });

  it("names days by where you sleep, with a travel day between cities", () => {
    const kinds = describeDays(planDays(stops, 16));
    expect(kinds[0]).toEqual({ kind: "stay", base: "Tokyo" });
    expect(kinds).toContainEqual({ kind: "travel", from: "Tokyo", to: "Kyoto" });
    expect(kinds).toContainEqual({ kind: "travel", from: "Kyoto", to: "Osaka" });
    expect(kinds.at(-1)).toMatchObject({ base: "Osaka" });
  });

  it("packs a short trip into its days without splitting a city", () => {
    const plan = planDays(stops, 3);
    expect(plan.map((d) => [...new Set(d.map((s) => cityOf(s.name)))])).toEqual([["Tokyo"], ["Kyoto"], ["Osaka"]]);
  });

  it("puts everything on one day when the trip is one day", () => {
    expect(planDays(stops, 1)).toEqual([expect.arrayContaining(stops)]);
  });
});

describe("baseName", () => {
  it("finds the city two wards share", () => {
    expect(baseName(stops.filter((s) => s.address.includes("Tokyo")))).toBe("Tokyo");
    expect(baseName(stops.filter((s) => s.address.includes("Kyoto")))).toBe("Kyoto");
  });

  it("uses both days for close stops in one city", () => {
    const ist = [
      { id: "a", itemId: "a", name: "Hagia Sophia", city: "Istanbul", address: "Sultanahmet, Fatih, Istanbul, Türkiye", latitude: 41.0086, longitude: 28.9802 },
      { id: "b", itemId: "b", name: "Namlı Gurme", city: "Istanbul", address: "Rıhtım Cd. 1, Karaköy, Istanbul, Türkiye", latitude: 41.0227, longitude: 28.9771 },
      { id: "c", itemId: "c", name: "Galata Tower", city: "Istanbul", address: "Bereketzade, Galata, Istanbul, Türkiye", latitude: 41.0256, longitude: 28.9742 },
    ];
    const days = planDays(ist, 2);
    expect(days.map((d) => d.length).sort()).toEqual([1, 2]);
  });
});
