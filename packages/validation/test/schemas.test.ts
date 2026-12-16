import { describe, expect, it } from "vitest";
import { createShareSchema, createTripSchema } from "../src";
describe("createShareSchema", () => {
  it.each([
    [{ sourceUrl: "https://www.tiktok.com/@a/video/1" }, true],
    [{ sharedText: "Cafe in Kadikoy" }, true],
    [{ mediaAssetIds: ["3f2b8c1e-5d4a-4b6f-9c2e-1a7d8e9f0b1c"] }, true],
    [{}, false],
    [{ sharedText: "   " }, false],
    [{ sourceUrl: "http://example.com" }, false],
    [{ sourceUrl: "file:///etc/passwd" }, false],
    [{ sharedText: "x".repeat(10_001) }, false],
  ])("%j -> %s", (input, ok) => {
    expect(createShareSchema.safeParse(input).success).toBe(ok);
  });
});
describe("createTripSchema", () => {
  it("rejects an end date before the start date", () => {
    expect(createTripSchema.safeParse({ title: "Rome", startsOn: "2027-06-10", endsOn: "2027-06-01" }).success).toBe(false);
  });
  it("accepts a trip without dates", () => {
    expect(createTripSchema.safeParse({ title: "Japan" }).success).toBe(true);
  });
});
