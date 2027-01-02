// Invites to a shared map: https://tripos.muhsinulusoy.dev/m/<token>. The Android app claims this path; everywhere else
// (an iPhone, a computer) the web page at /ortak lets the person join and use the map in the browser.
const TOKEN = /^[A-Za-z0-9_-]{24,64}$/;

export const onRequestGet = (context: { request: Request; params: { token?: string | string[] } }) => {
  const token = typeof context.params.token === "string" ? context.params.token : "";
  return new Response(null, {
    status: 302,
    headers: { Location: TOKEN.test(token) ? `/ortak?t=${token}` : "/ortak", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" },
  });
};
