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

type Shared = { sourceUrl: string | null; sharedText: string | null; notes?: string };

/** Follows a TikTok share link to the video's own address, without its tracking query, and keeps the page it landed on. */
async function openTikTokLink(url: string, fetcher: typeof fetch, notes: string[]): Promise<{ url: string; html: string | null }> {
  let u: URL;
  try { u = new URL(url); } catch { return { url, html: null }; }
  if (!isTikTok(u.hostname)) return { url, html: null };
  const page = await withTimeout(8000, async (signal) => {
    const res = await fetcher(url, { signal, headers: { "User-Agent": BROWSER_UA, Accept: "text/html", "Accept-Language": "en-US,en;q=0.9" } });
    notes.push(`app page ${res.status}`);
    return { final: res.url, html: res.ok ? (await res.text()).slice(0, 4_000_000) : null };
  });
  if (!page) notes.push("app page: no answer");
  let final = url;
  try {
    const f = new URL(page?.final || url);
    if (isTikTok(f.hostname) && VIDEO_PATH.test(f.pathname)) final = `https://www.tiktok.com${f.pathname}`;
  } catch { /* no usable address */ }
  return { url: final, html: page?.html ?? null };
}

const VIDEO_PATH = /^\/@[^/]+\/(video|photo)\/\d+/;

/** Follows a TikTok share link to the video's own address, without its tracking query. */
export async function resolveTikTokLink(url: string, fetcher: typeof fetch = fetch): Promise<string> {
  try {
    const u = new URL(url);
    if (isTikTok(u.hostname) && VIDEO_PATH.test(u.pathname)) return `${u.origin}${u.pathname}`;
  } catch { return url; }
  return (await openTikTokLink(url, fetcher, [])).url;
}

/** The caption a TikTok page carries: in its data, or quoted in its description. Exported for tests. */
export function tiktokCaptionFromPage(html: string): { caption: string; author: string } {
  const field = (name: string) => {
    const raw = new RegExp(`"${name}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`).exec(html)?.[1];
    if (raw === undefined) return "";
    try { return (JSON.parse(`"${raw}"`) as string).trim(); } catch { return ""; }
  };
  const author = field("uniqueId");
  let caption = field("desc");
  if (!caption) {
    const description = metaContent(html, "og:description") ?? metaContent(html, "description") ?? "";
    if (description && !/^(TikTok\s*-\s*)?Make Your Day/i.test(description)) {
      caption = /:\s*["\u201c](.+?)["\u201d]\.?(\s|$)/s.exec(description)?.[1]?.trim() || description;
    }
  }
  return { caption, author };
}

/**
 * For a TikTok, Instagram or YouTube link: the post's own address and its caption, read on the phone.
 * Anything else comes back unchanged. notes says what happened, without any of the post's content.
 */
export async function addLinkDetails(input: Shared, fetcher: typeof fetch = fetch): Promise<Shared> {
  if (!input.sourceUrl) return input;
  let host: string;
  try { host = new URL(input.sourceUrl).hostname; } catch { return input; }
  if (/(^|\.)instagram\.com$/i.test(host)) return addInstagramDetails(input, fetcher);
  if (/(^|\.)(youtube\.com|youtu\.be)$/i.test(host)) return addYouTubeDetails(input, fetcher);
  if (!isTikTok(host)) return input;
  const notes: string[] = input.notes ? [input.notes] : [];
  const done = (sourceUrl: string, caption: string, author: string): Shared => {
    const parts = [input.sharedText, caption && `Caption: ${caption}`, author && `By: ${author}`].filter(Boolean);
    return { sourceUrl, sharedText: parts.length ? parts.join("\n").slice(0, 10000) : null, notes: notes.join("; ").slice(0, 2000) };
  };
  // Already read on the phone from the video itself (see readTikTokLink): nothing to add.
  if (input.sharedText && /^Caption: /m.test(input.sharedText)) {
    return done(await resolveTikTokLink(input.sourceUrl, fetcher), "", "");
  }
  const opened = await openTikTokLink(input.sourceUrl, fetcher, notes);
  // TikTok's public oEmbed, asked like a browser would (it may turn away the app's own default client).
  const meta = await withTimeout(6000, async (signal) => {
    const res = await fetcher(`https://www.tiktok.com/oembed?url=${encodeURIComponent(opened.url)}`, {
      signal, headers: { "User-Agent": BROWSER_UA, Accept: "application/json" },
    });
    notes.push(`app oembed ${res.status}`);
    return res.ok ? ((await res.json()) as { title?: unknown; author_name?: unknown }) : null;
  });
  let caption = typeof meta?.title === "string" ? meta.title.trim() : "";
  let author = typeof meta?.author_name === "string" ? meta.author_name.trim() : "";
  if (!caption && opened.html) {
    const fromPage = tiktokCaptionFromPage(opened.html);
    caption = fromPage.caption;
    author ||= fromPage.author && `@${fromPage.author}`;
    notes.push(`page caption ${caption.length} chars`);
  }
  return done(opened.url, caption, author);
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

/** The caption in Instagram's public embed of a post (instagram.com/p/…/embed/captioned/). Exported for tests. */
export function instagramCaptionFromEmbed(html: string): { caption: string; author: string } {
  const block = /<div class="Caption"[^>]*>([\s\S]*?)<div class="CaptionComments"/.exec(html)?.[1]
    ?? /<div class="Caption"[^>]*>([\s\S]*?)<\/div>/.exec(html)?.[1];
  if (!block) return { caption: "", author: "" };
  const author = /class="CaptionUsername"[^>]*>([^<]+)</.exec(block)?.[1]?.trim() ?? "";
  const text = decodeEntities(
    block.replace(/<a[^>]*class="CaptionUsername"[^>]*>[^<]*<\/a>/, "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, ""),
  ).replace(/\n{3,}/g, "\n\n").trim();
  return { caption: text, author };
}

/**
 * For an Instagram post or reel: its public page, opened on the phone, usually carries the
 * caption in its description ("… likes, … comments - name on date: "caption""). When Instagram
 * answers with its sign-in page instead, the post's public embed usually still shows the caption.
 */
export async function addInstagramDetails(input: Shared, fetcher: typeof fetch = fetch): Promise<Shared> {
  if (!input.sourceUrl) return input;
  let sourceUrl = input.sourceUrl;
  try { const u = new URL(sourceUrl); sourceUrl = `${u.origin}${u.pathname}`; } catch { return input; }
  const notes: string[] = input.notes ? [input.notes] : [];
  if (input.sharedText && /^Caption: /m.test(input.sharedText)) return { ...input, sourceUrl };
  const finish = (caption: string, author: string): Shared => {
    const parts = [input.sharedText, caption && `Caption: ${caption}`, author && `By: @${author}`].filter(Boolean);
    return { sourceUrl, sharedText: parts.length ? parts.join("\n").slice(0, 10000) : null, notes: notes.join("; ").slice(0, 2000) };
  };
  const headers = { "User-Agent": BROWSER_UA, Accept: "text/html", "Accept-Language": "en-US,en;q=0.9" };
  const html = await withTimeout(8000, async (signal) => {
    const res = await fetcher(sourceUrl, { signal, headers });
    notes.push(`instagram page ${res.status}`);
    return res.ok ? (await res.text()).slice(0, 2_000_000) : null;
  });
  const description = html ? metaContent(html, "og:description") ?? metaContent(html, "description") : null;
  const signIn = /^(Create an account or log in|Log in|Sign up)/i;
  if (description && !signIn.test(description)) {
    // Keep the caption itself when the description has Instagram's "… on date: "caption"" form.
    const quoted = /:\s*["\u201c](.+)["\u201d]\.?\s*$/s.exec(description)?.[1]?.trim();
    const author = /-\s*([A-Za-z0-9._]+)\s+on\s/.exec(description)?.[1] ?? "";
    notes.push("caption from page");
    return finish(quoted || description, author);
  }
  notes.push(description ? "page was sign-in" : "page had no description");
  // The post's public embed, which Instagram serves to any website that shows the post.
  const code = /^\/(?:[A-Za-z0-9._]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/.exec(new URL(sourceUrl).pathname);
  if (!code) return finish("", "");
  const kind = code[1] === "p" ? "p" : code[1] === "tv" ? "tv" : "reel";
  const embed = await withTimeout(8000, async (signal) => {
    const res = await fetcher(`https://www.instagram.com/${kind}/${code[2]}/embed/captioned/`, { signal, headers });
    notes.push(`instagram embed ${res.status}`);
    return res.ok ? (await res.text()).slice(0, 2_000_000) : null;
  });
  const fromEmbed = embed ? instagramCaptionFromEmbed(embed) : { caption: "", author: "" };
  notes.push(`embed caption ${fromEmbed.caption.length} chars`);
  return finish(fromEmbed.caption, fromEmbed.author);
}

/**
 * For a YouTube video or Short: its title and channel from YouTube's public oEmbed, and the
 * description the uploader wrote, read from the video's page on the phone. Descriptions often
 * name the places shown. Whatever can't be read is left out.
 */
export async function addYouTubeDetails(input: Shared, fetcher: typeof fetch = fetch): Promise<Shared> {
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
  return { sourceUrl, sharedText: parts.length ? parts.join("\n").slice(0, 10000) : null, notes: input.notes };
}
