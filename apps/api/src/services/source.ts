type Platform = "instagram" | "tiktok" | "youtube" | "other";

const TRACKING = /^(utm_.+|igsh|igshid|si|fbclid|gclid|_r|_t|share_app_id)$/i;

export function normalizeUrl(raw: string): string {
  const url = new URL(raw);
  url.hash = "";
  url.username = "";
  url.password = "";
  for (const key of [...url.searchParams.keys()]) if (TRACKING.test(key)) url.searchParams.delete(key);
  url.searchParams.sort();
  return url.toString();
}

export function detectPlatform(url: string | null): Platform {
  if (!url) return "other";
  const host = new URL(url).hostname.toLowerCase();
  const is = (domain: string) => host === domain || host.endsWith(`.${domain}`);
  if (is("instagram.com")) return "instagram";
  if (is("tiktok.com")) return "tiktok";
  if (is("youtube.com") || is("youtu.be")) return "youtube";
  return "other";
}

export async function sourceHash(normalizedUrl: string | null, text: string | null): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify([normalizedUrl, text]));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
