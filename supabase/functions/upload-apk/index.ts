// Gives this repository's app build jobs a one-time URL to upload their download to the public `downloads` bucket.
// Proof of who is calling is a GitHub Actions OIDC token: signed by GitHub, for this repository, from the
// android.yml or macos.yml workflow on main. Each workflow may write only its own files, nothing else is
// accepted, and the caller never sees a Supabase key.
import { createRemoteJWKSet, jwtVerify } from "npm:jose@5.9.6";
import { createClient } from "npm:@supabase/supabase-js@2.58.0";

const ISSUER = "https://token.actions.githubusercontent.com";
const AUDIENCE = "tripos-apk-upload";
const REPO = "mhsnlsy/tripos";
const FILES: Record<string, Set<string>> = {
  [`${REPO}/.github/workflows/android.yml@refs/heads/main`]: new Set(["android/TripOS.apk", "android/version.json"]),
  [`${REPO}/.github/workflows/macos.yml@refs/heads/main`]: new Set(["macos/TripOS.dmg", "macos/version.json"]),
};
const jwks = createRemoteJWKSet(new URL(`${ISSUER}/.well-known/jwks`));

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
  const token = req.headers.get("x-github-oidc") ?? "";
  let allowed: Set<string> | undefined;
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer: ISSUER, audience: AUDIENCE });
    allowed = Object.hasOwn(FILES, String(payload.job_workflow_ref)) ? FILES[String(payload.job_workflow_ref)] : undefined;
    if (payload.repository !== REPO || payload.ref !== "refs/heads/main" || !allowed) return json(403, { error: "not_allowed" });
  } catch {
    return json(401, { error: "bad_token" });
  }
  const { path } = (await req.json().catch(() => ({}))) as { path?: string };
  if (!path || !allowed?.has(path)) return json(400, { error: "bad_path" });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data, error } = await admin.storage.from("downloads").createSignedUploadUrl(path, { upsert: true });
  if (error) return json(500, { error: "storage", message: error.message });
  return json(200, { signedUrl: data.signedUrl, path });
});
