/** Collects the text a shared link or caption gives us. Public metadata only; no logins, no media downloads. */
export type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

export interface SourceContent {
  text: string;
  title: string | null;
  author: string | null;
  image: string | null;
}

const MAX_BYTES = 1_500_000;
const UA = "TripOS/0.2 (+https://tripos.muhsinulusoy.dev; link preview)";

export function isSafeUrl(raw: string): boolean {
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  const h = u.hostname.toLowerCase().replace(/\.$/, "");
  if (u.protocol !== "https:" || u.port || u.username || u.password) return false;
  if (!h.includes(".") || h.includes(":") || /^[\d.]+$/.test(h)) return false;
  return !/(^|\.)(localhost|local|internal|test|home\.arpa)$/.test(h);
}

async function get(fetcher: Fetcher, url: string): Promise<Response | null> {
  let current = url;
  for (let hop = 0; hop < 4; hop++) {
    if (!isSafeUrl(current)) return null;
    const res = await fetcher(current, {
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
      headers: { "User-Agent": UA, Accept: "text/html,application/json;q=0.9", "Accept-Language": "en,tr;q=0.8" },
    }).catch(() => null);
    if (!res) return null;
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) { current = new URL(location, current).toString(); continue; }
    return res.ok ? res : null;
  }
  return null;
}

async function readCapped(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let out = "", size = 0;
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    out += decoder.decode(value, { stream: true });
  }
  await reader.cancel().catch(() => {});
  return out;
}

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s: string) =>
  s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== "#") return entities[e.toLowerCase()] ?? m;
    const n = e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });

export function parseHtml(html: string) {
  const meta: Record<string, string> = {};
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = /(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    const value = /content\s*=\s*"([^"]*)"/i.exec(tag)?.[1] ?? /content\s*=\s*'([^']*)'/i.exec(tag)?.[1];
    if (key && value && !(key in meta)) meta[key] = decode(value);
  }
  const rawTitle = meta["og:title"] ?? /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1];
  const body = decode(
    html.replace(/<(script|style|noscript|svg|nav|footer|header)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<head\b[\s\S]*?<\/head>/i, " ").replace(/<[^>]+>/g, " "),
  ).replace(/\s+/g, " ").trim();
  return {
    title: rawTitle ? decode(rawTitle).trim() : null,
    description: meta["og:description"] ?? meta["description"] ?? null,
    image: meta["og:image"] ?? null,
    author: meta["author"] ?? null,
    body,
  };
}

/** The address a short or tracking TikTok link stands for, as https://www.tiktok.com/@user/video/ID. */
export function canonicalTikTok(raw: string, allowBare = true): string | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (!/(^|\.)tiktok\.com$/i.test(u.hostname)) return null;
  const full = /^\/(@[^/]+)\/(video|photo)\/(\d{6,})/.exec(u.pathname);
  if (full) return `https://www.tiktok.com/${full[1]}/${full[2]}/${full[3]}`;
  // An address with only the video number (m.tiktok.com/v/123.html); TikTok usually redirects it on to the full one.
  const bare = allowBare ? /^\/(?:v|video|embed(?:\/v2)?)\/(\d{6,})/.exec(u.pathname) : null;
  return bare ? `https://www.tiktok.com/@/video/${bare[1]}` : null;
}

/** Follows a TikTok share link (vt./vm.tiktok.com, tiktok.com/t/) to the video it points at, without loading the page. */
async function resolveTikTok(fetcher: Fetcher, url: string): Promise<string | null> {
  let current = url;
  for (let hop = 0; hop < 4; hop++) {
    const canonical = canonicalTikTok(current, false);
    if (canonical) return canonical;
    const u = new URL(current);
    const shortLink = /^(vt|vm)\.tiktok\.com$/i.test(u.hostname) || (/(^|\.)tiktok\.com$/i.test(u.hostname) && u.pathname.startsWith("/t/"));
    const tiktokHop = hop > 0 && /(^|\.)tiktok\.com$/i.test(u.hostname);
    if (!isSafeUrl(current) || !(shortLink || tiktokHop)) return hop > 0 ? canonicalTikTok(current) : null;
    const res = await fetcher(current, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
      headers: { "User-Agent": UA, Accept: "text/html" },
    }).catch(() => null);
    await res?.body?.cancel().catch(() => {});
    const location = res?.headers.get("location");
    if (!res || res.status < 300 || res.status >= 400 || !location) return canonicalTikTok(current);
    current = new URL(location, current).toString();
  }
  return canonicalTikTok(current);
}

const oembedFor = (url: string, platform: string) =>
  platform === "youtube" ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`
  : platform === "tiktok" ? `https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`
  : null;

export async function gatherContent(fetcher: Fetcher, url: string | null, platform: string, texts: (string | null | undefined)[]): Promise<SourceContent> {
  const out: SourceContent = { text: "", title: null, author: null, image: null };
  const parts: string[] = texts.filter((t): t is string => !!t?.trim());
  if (url) {
    // TikTok's share sheet hands out short links (vt.tiktok.com/…), which its oEmbed doesn't accept.
    const target = platform === "tiktok" ? (await resolveTikTok(fetcher, url)) ?? url : url;
    const oembed = oembedFor(target, platform);
    if (oembed) {
      const res = await get(fetcher, oembed);
      const data = res ? ((await res.json().catch(() => null)) as Record<string, unknown> | null) : null;
      if (data) {
        if (typeof data.title === "string") out.title = data.title;
        if (typeof data.author_name === "string") out.author = data.author_name;
        if (typeof data.thumbnail_url === "string") out.image = data.thumbnail_url;
      }
    }
    if (platform !== "tiktok" || !out.title) {
      const res = await get(fetcher, target);
      if (res && (res.headers.get("content-type") ?? "").includes("html")) {
        const page = parseHtml(await readCapped(res));
        out.title ??= page.title;
        out.author ??= page.author;
        out.image ??= page.image;
        // Social pages render boilerplate; only their description is useful. Articles get their body text.
        const generic = /^(Enjoy the videos and music you love|Create an account or log in)/i;
        if (page.description && !generic.test(page.description)) parts.push(page.description);
        if (platform === "other") parts.push(page.body.slice(0, 7000));
      }
    }
    const genericTitle = /^(Instagram|TikTok.*|- YouTube|YouTube|Login.*)$/i;
    if (out.title && genericTitle.test(out.title)) out.title = null;
    if (out.title) parts.unshift(out.title);
  }
  if (out.image && !isSafeUrl(out.image)) out.image = null;
  out.title = out.title?.slice(0, 300) ?? null;
  out.author = out.author?.slice(0, 200) ?? null;
  out.text = [...new Set(parts)].join("\n").slice(0, 9000);
  return out;
}
