// The shared map page, with a link preview for an invite (?t=<token>), so a message shows who is asking.
// Reading an invite for the preview doesn't use it up.
interface Context { request: Request; env: { SUPABASE_URL?: string; SUPABASE_PUBLISHABLE_KEY?: string }; next: () => Promise<Response> }
const TOKEN = /^[A-Za-z0-9_-]{24,64}$/;

async function peek(env: Context["env"], token: string): Promise<{ title: string; from: string } | null> {
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) return null;
  const res = await fetch(`${env.SUPABASE_URL.replace(/\/+$/, "")}/rest/v1/rpc/peek_map_invite`, {
    method: "POST",
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ p_token: token }),
  });
  return res.ok ? ((await res.json()) as { title: string; from: string } | null) : null;
}

export const onRequestGet = async ({ request, env, next }: Context) => {
  const page = await next();
  const url = new URL(request.url);
  const token = url.searchParams.get("t") ?? "";
  const invite = TOKEN.test(token) ? await peek(env, token).catch(() => null) : null;
  const title = invite ? `${invite.from} seni “${invite.title}” haritasına çağırdı` : "Ortak harita · TripOS";
  const description = "Birbirinize attığınız mekân videoları tek haritada.";
  const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const meta = [["og:type", "website"], ["og:site_name", "TripOS"], ["og:title", title], ["og:description", description], ["og:image", `${url.origin}/og-map.png`]];
  const tags = meta.map(([k, v]) => `<meta property="${k}" content="${esc(v!)}">`).join("") + `<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">`;
  const headers = new Headers(page.headers);
  headers.set("Cache-Control", "no-store");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("X-Robots-Tag", "noindex");
  headers.delete("Content-Length");
  // HTMLRewriter is a Workers runtime global.
  const rewriter = new (globalThis as unknown as { HTMLRewriter: new () => {
    on(sel: string, h: { element?: (e: { setInnerContent(c: string): void; append(c: string, o: { html: boolean }): void }) => void }): unknown;
    transform(r: Response): Response;
  } }).HTMLRewriter();
  rewriter.on("title", { element: (e) => e.setInnerContent(title) });
  rewriter.on("head", { element: (e) => e.append(tags, { html: true }) });
  return rewriter.transform(new Response(page.body, { status: page.status, headers }));
};
