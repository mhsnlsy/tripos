import { describe, expect, it } from "vitest";
import { workersAiPlanner } from "../src/services/plan";
import type { PlaceMatch } from "../src/services/geocode";

const at = (name: string, country: string, id: string): PlaceMatch => ({ provider: "osm", providerPlaceId: id, name, category: "attraction", address: null, city: null, country, latitude: 35, longitude: 139 });
const ai = (reply: unknown) => ({ run: async () => ({ response: JSON.stringify(reply) }) });

describe("trip ideas", () => {
  it("keeps only ideas found on the map in the trip's country, once each", async () => {
    const searched: string[] = [];
    const map: Record<string, PlaceMatch[]> = {
      "Senso-ji": [at("Sensō-ji", "Japan", "n/1")],
      "Fushimi Inari Taisha": [at("Fushimi Inari Taisha", "Japan", "n/2")],
      "Golden Pavilion": [at("Golden Pavilion Restaurant", "United States", "n/3")],
      "Made Up Shrine": [],
      "Sensoji": [at("Sensō-ji", "Japan", "n/1")],
    };
    const planner = workersAiPlanner(ai({
      destination: { name: "Japan", country: "Japan", kind: "country" },
      cities: [{ name: "Tokyo", days: 3, why: "Capital" }, { name: "Kyoto", days: 40, why: "Temples" }],
      places: [
        { name: "Senso-ji", city: "Tokyo", category: "attraction", why: "Oldest temple" },
        { name: "Fushimi Inari Taisha", city: "Kyoto", category: "nonsense", why: "Gates" },
        { name: "Golden Pavilion", city: "Kyoto", category: "attraction", why: "" },
        { name: "Made Up Shrine", city: "Kyoto", category: "attraction", why: "" },
        { name: "Sensoji", city: "Tokyo", category: "attraction", why: "" },
        { name: "Tokyo Tower", city: "Tokyo", category: "attraction", why: "" },
      ],
    }), async (q) => { searched.push(q); return map[q.split(",")[0]!] ?? []; }, async () => {}, 0);
    const out = await planner.ideas("Japonya", { skip: ["Tokyo Tower"] });
    expect(out.destination).toEqual({ name: "Japan", country: "Japan", kind: "country" });
    expect(out.cities).toEqual([{ name: "Tokyo", days: 3, why: "Capital" }, { name: "Kyoto", days: 30, why: "Temples" }]);
    expect(out.ideas.map((i) => [i.name, i.category, i.match.providerPlaceId])).toEqual([["Senso-ji", "attraction", "n/1"], ["Fushimi Inari Taisha", "attraction", "n/2"]]);
    expect(searched).not.toContain("Tokyo Tower, Tokyo, Japan");
  });
  it("uses the destination as the country when the model leaves it empty", async () => {
    const planner = workersAiPlanner(ai({ destination: { name: "Japan", country: null, kind: "country" }, places: [{ name: "Meiji Shrine", city: "Tokyo" }] }),
      async () => [at("Meiji Shrine", "United States", "n/9"), at("Meiji Shrine", "Japan", "n/8")], async () => {}, 0);
    const out = await planner.ideas("Japonya", { skip: [] });
    expect(out.destination?.country).toBe("Japan");
    expect(out.ideas.map((i) => i.match.providerPlaceId)).toEqual(["n/8"]);
  });
  it("parses travel tips defensively", async () => {
    const planner = workersAiPlanner(ai({
      legs: [{ from: "Tokyo", to: "Kyoto", options: [{ mode: "High-speed train", duration: "about 2 h 15 min", cost: null, note: "Shinkansen" }, { mode: "" }] }, { from: "Kyoto", to: "Osaka", options: [] }],
      cities: [{ city: "Tokyo", tips: ["Get a Suica card", 4] }, { city: "Osaka", tips: [] }],
    }), async () => [], async () => {}, 0);
    expect(await planner.travelTips("Japan", ["Tokyo", "Kyoto"])).toEqual({
      legs: [{ from: "Tokyo", to: "Kyoto", options: [{ mode: "high-speed train", duration: "about 2 h 15 min", cost: null, note: "Shinkansen" }] }],
      cities: [{ city: "Tokyo", tips: ["Get a Suica card"] }],
    });
  });
});
