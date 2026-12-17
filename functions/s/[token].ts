// Public share links: https://tripos.muhsinulusoy.dev/s/<token>.
// The web app shows them at /shared?t=<token>; native apps can claim the /s/ path (App Links / Universal Links).
const TOKEN = /^[A-Za-z0-9_-]{24,64}$/;

export const onRequestGet = (context: { request: Request; params: { token?: string | string[] } }) => {
  const token = typeof context.params.token === "string" ? context.params.token : "";
  const to = new URL(TOKEN.test(token) ? `/shared?t=${token}` : "/shared", context.request.url);
  return new Response(null, {
    status: 302,
    headers: { Location: to.pathname + to.search, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" },
  });
};
