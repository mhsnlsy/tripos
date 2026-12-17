/**
 * Reads a TikTok link's caption on the phone before it is sent.
 *
 * TikTok answers the phone, but not always TripOS's server: from the server, a share
 * link (vt.tiktok.com/…) can land on TikTok's generic page with no caption. The phone
 * follows the link to the video and asks TikTok's public oEmbed for its caption, then
 * sends both along. If anything here fails, the share goes as it was.
 */
const isTikTok = (host: string) => /(^|\.)tiktok\.com$/i.test(host);

async function withTimeout<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try { return await run(ctrl.signal); } catch { return null; } finally { clearTimeout(timer); }
}

/** Follows a TikTok share link to the video's own address, without its tracking query. */
export async function resolveTikTokLink(url: string, fetcher: typeof fetch = fetch): Promise<string> {
  let u: URL;
  try { u = new URL(url); } catch { return url; }
  if (!isTikTok(u.hostname)) return url;
  if (/^\/@[^/]+\/(video|photo)\/\d+/.test(u.pathname)) return `${u.origin}${u.pathname}`;
  const final = await withTimeout(6000, async (signal) => (await fetcher(url, { signal, headers: { Accept: "text/html" } })).url);
  try {
    const f = new URL(final ?? "");
    if (isTikTok(f.hostname) && /^\/@[^/]+\/(video|photo)\/\d+/.test(f.pathname)) return `https://www.tiktok.com${f.pathname}`;
  } catch { /* no usable address */ }
  return url;
}

/** For a TikTok link: the video's own address and its caption, read on the phone. Anything else comes back unchanged. */
export async function addLinkDetails(
  input: { sourceUrl: string | null; sharedText: string | null },
  fetcher: typeof fetch = fetch,
): Promise<{ sourceUrl: string | null; sharedText: string | null }> {
  if (!input.sourceUrl) return input;
  let host: string;
  try { host = new URL(input.sourceUrl).hostname; } catch { return input; }
  if (!isTikTok(host)) return input;
  const sourceUrl = await resolveTikTokLink(input.sourceUrl, fetcher);
  // Already read on the phone from the video itself (see readTikTokLink): nothing to add.
  if (input.sharedText && /^Caption: /m.test(input.sharedText)) return { sourceUrl, sharedText: input.sharedText };
  const meta = await withTimeout(6000, async (signal) => {
    const res = await fetcher(`https://www.tiktok.com/oembed?url=${encodeURIComponent(sourceUrl)}`, { signal });
    if (!res.ok) return null;
    return (await res.json()) as { title?: unknown; author_name?: unknown };
  });
  const caption = typeof meta?.title === "string" ? meta.title.trim() : "";
  const author = typeof meta?.author_name === "string" ? meta.author_name.trim() : "";
  const parts = [input.sharedText, caption && `Caption: ${caption}`, author && `By: ${author}`].filter(Boolean);
  return { sourceUrl, sharedText: parts.length ? parts.join("\n").slice(0, 10000) : null };
}
