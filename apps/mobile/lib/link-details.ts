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
  if (/(^|\.)instagram\.com$/i.test(host)) return addInstagramDetails(input, fetcher);
  if (/(^|\.)(youtube\.com|youtu\.be)$/i.test(host)) return addYouTubeDetails(input, fetcher);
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

const BROWSER_UA = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

const decodeEntities = (t: string) =>
  t.replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

function metaContent(html: string, property: string): string | null {
  const tag = new RegExp(`<meta[^>]+(?:property|name)=["']${property}["'][^>]*>`, "i").exec(html)?.[0];
  const content = tag ? /content=["']([^"']*)["']/i.exec(tag)?.[1] : null;
  return content ? decodeEntities(content).trim() : null;
}

/**
 * For an Instagram post or reel: its public page, opened on the phone, usually carries the
 * caption in its description ("… likes, … comments - name on date: "caption""). TripOS's
 * server mostly gets Instagram's sign-in page instead. Nothing is sent if the page is a sign-in.
 */
export async function addInstagramDetails(
  input: { sourceUrl: string | null; sharedText: string | null },
  fetcher: typeof fetch = fetch,
): Promise<{ sourceUrl: string | null; sharedText: string | null }> {
  if (!input.sourceUrl) return input;
  let sourceUrl = input.sourceUrl;
  try { const u = new URL(sourceUrl); sourceUrl = `${u.origin}${u.pathname}`; } catch { return input; }
  if (input.sharedText && /^Caption: /m.test(input.sharedText)) return { sourceUrl, sharedText: input.sharedText };
  const html = await withTimeout(8000, async (signal) => {
    const res = await fetcher(sourceUrl, { signal, headers: { "User-Agent": BROWSER_UA, Accept: "text/html", "Accept-Language": "en-US,en;q=0.9" } });
    return res.ok ? (await res.text()).slice(0, 2_000_000) : null;
  });
  const description = html ? metaContent(html, "og:description") ?? metaContent(html, "description") : null;
  const signIn = /^(Create an account or log in|Log in|Sign up)/i;
  if (!description || signIn.test(description)) return { sourceUrl, sharedText: input.sharedText };
  // Keep the caption itself when the description has Instagram's "… on date: "caption"" form.
  const quoted = /:\s*["\u201c](.+)["\u201d]\.?\s*$/s.exec(description)?.[1]?.trim();
  const caption = quoted || description;
  const author = /-\s*([A-Za-z0-9._]+)\s+on\s/.exec(description)?.[1] ?? "";
  const parts = [input.sharedText, `Caption: ${caption}`, author && `By: @${author}`].filter(Boolean);
  return { sourceUrl, sharedText: parts.join("\n").slice(0, 10000) };
}

/**
 * For a YouTube video or Short: its title and channel from YouTube's public oEmbed, and the
 * description the uploader wrote, read from the video's page on the phone. Descriptions often
 * name the places shown. Whatever can't be read is left out.
 */
export async function addYouTubeDetails(
  input: { sourceUrl: string | null; sharedText: string | null },
  fetcher: typeof fetch = fetch,
): Promise<{ sourceUrl: string | null; sharedText: string | null }> {
  if (!input.sourceUrl) return input;
  let sourceUrl = input.sourceUrl;
  try {
    const u = new URL(sourceUrl);
    u.searchParams.delete("si");
    u.searchParams.delete("feature");
    sourceUrl = u.toString();
  } catch { return input; }
  if (input.sharedText && /^Caption: /m.test(input.sharedText)) return { sourceUrl, sharedText: input.sharedText };
  const [meta, html] = await Promise.all([
    withTimeout(6000, async (signal) => {
      const res = await fetcher(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(sourceUrl)}`, { signal });
      return res.ok ? ((await res.json()) as { title?: unknown; author_name?: unknown }) : null;
    }),
    withTimeout(8000, async (signal) => {
      const res = await fetcher(sourceUrl, { signal, headers: { "User-Agent": BROWSER_UA, Accept: "text/html", "Accept-Language": "en-US,en;q=0.9" } });
      return res.ok ? (await res.text()).slice(0, 3_000_000) : null;
    }),
  ]);
  const title = typeof meta?.title === "string" ? meta.title.trim() : "";
  const author = typeof meta?.author_name === "string" ? meta.author_name.trim() : "";
  let description = "";
  const raw = html ? /"shortDescription":"((?:[^"\\]|\\.)*)"/.exec(html)?.[1] : undefined;
  if (raw) {
    try { description = (JSON.parse(`"${raw}"`) as string).trim(); } catch { /* unreadable */ }
  }
  if (!description && html) {
    const og = metaContent(html, "og:description") ?? "";
    if (!/^(Enjoy the videos and music you love|Before you continue)/i.test(og)) description = og;
  }
  const parts = [
    input.sharedText,
    title && `Caption: ${title}`,
    description && `Description: ${description.slice(0, 4000)}`,
    author && `By: ${author}`,
  ].filter(Boolean);
  return { sourceUrl, sharedText: parts.length ? parts.join("\n").slice(0, 10000) : null };
}
