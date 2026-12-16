import { expect, it } from "vitest";
import { detectPlatform, normalizeUrl } from "../src/services/source";
it.each([
  ["https://www.instagram.com/reel/abc/", "instagram"],
  ["https://vm.tiktok.com/ZM123/", "tiktok"],
  ["https://youtu.be/abc", "youtube"],
  ["https://m.youtube.com/shorts/abc", "youtube"],
  ["https://nottiktok.com/x", "other"],
  ["https://tiktok.com.evil.test/x", "other"],
])("%s -> %s", (url, expected) => expect(detectPlatform(url)).toBe(expected));
it("drops tracking parameters but keeps meaningful ones", () => {
  expect(normalizeUrl("https://www.youtube.com/watch?v=abc&si=xyz&utm_source=share#t")).toBe("https://www.youtube.com/watch?v=abc");
});
