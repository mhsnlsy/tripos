// Serves the static shared view with link-preview tags for the trip or collection behind ?t=<token>,
// so a link pasted into a chat shows its title. Reads go through the same public database function
// as the app (get_shared), so a link that's turned off shows nothing here either.
interface Env { SUPABASE_URL?: string; SUPABASE_PUBLISHABLE_KEY?: string }
interface Context { request: Request; env: Env; next: () => Promise<Response> }
type Shared =
  | { kind: "trip"; title: string; destination: string | null; days: { places: unknown[] }[] }
  | { kind: "collection"; title: string; description: string | null; places: { city: string | null }[] };

const TOKEN = /^[A-Za-z0-9_-]{24,64}$/;
const n = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

async function load(env: Env, token: string): Promise<Shared | null> {
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) return null;
  const res = await fetch(`${env.SUPABASE_URL.replace(/\/+$/, "")}/rest/v1/rpc/get_shared`, {
    method: "POST",
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ p_token: token }),
  });
  return res.ok ? ((await res.json()) as Shared | null) : null;
}

function describe(s: Shared) {
  if (s.kind === "trip") {
    const stops = s.days.reduce((sum, d) => sum + d.places.length, 0);
    return [s.destination, n(s.days.length, "day"), n(stops, "stop")].filter(Boolean).join(" · ") + ". View the plan and map on TripOS.";
  }
  const cities = [...new Set(s.places.map((p) => p.city).filter(Boolean))].slice(0, 3).join(", ");
  // Links to programmes in the description are for the page, not for the preview.
  const text = s.description?.replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim();
  return text?.slice(0, 160) || [n(s.places.length, "place"), cities].filter(Boolean).join(" · ") + ". Open the map.";
}

export const onRequestGet = async ({ request, env, next }: Context) => {
  const page = await next();
  const url = new URL(request.url);
  const token = url.searchParams.get("t") ?? "";
  let shared: Shared | null = null;
  if (TOKEN.test(token)) shared = await load(env, token).catch(() => null);

  // A collection is a personal map (a guide's for a guest, say), so its preview carries its own title.
  const title = !shared ? "Shared on TripOS" : shared.kind === "trip" ? `${shared.title} · TripOS` : shared.title;
  const description = shared ? describe(shared) : "A travel plan shared on TripOS.";
  const image = `${url.origin}/${shared?.kind === "collection" ? "og-map.png" : "og-share.png"}`;
  const meta = [
    ["og:type", "website"], ["og:site_name", "TripOS"], ["og:title", title], ["og:description", description],
    ["og:image", image], ["og:image:width", "1200"], ["og:image:height", "630"],
    ["twitter:card", "summary_large_image"], ["twitter:title", title], ["twitter:description", description], ["twitter:image", image],
  ];
  const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const tags = meta.map(([k, v]) => `<meta ${k!.startsWith("og:") ? "property" : "name"}="${k}" content="${esc(v!)}">`).join("")
    + `<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">`;

  const headers = new Headers(page.headers);
  headers.set("Cache-Control", "no-store");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("X-Robots-Tag", "noindex");
  headers.delete("Content-Length");
  // HTMLRewriter is a Workers runtime global.
  const rewriter = new (globalThis as unknown as { HTMLRewriter: new () => {
    on(sel: string, h: { element?: (e: { setInnerContent(c: string): void; append(c: string, o: { html: boolean }): void; setAttribute(n: string, v: string): void }) => void }): unknown;
    transform(r: Response): Response;
  } }).HTMLRewriter();
  rewriter.on("title", { element: (e) => e.setInnerContent(title) });
  rewriter.on('meta[name="description"]', { element: (e) => e.setAttribute("content", description) });
  rewriter.on("head", { element: (e) => e.append(tags, { html: true }) });
  return rewriter.transform(new Response(page.body, { status: page.status, headers }));
};
