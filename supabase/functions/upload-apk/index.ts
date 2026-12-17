// Gives this repository's Android build job a one-time URL to upload the APK to the public `downloads` bucket.
// Proof of who is calling is a GitHub Actions OIDC token: signed by GitHub, for this repository, from the
// android.yml workflow on main. Nothing else is accepted, and the caller never sees a Supabase key.
import { createRemoteJWKSet, jwtVerify } from "npm:jose@5.9.6";
import { createClient } from "npm:@supabase/supabase-js@2.58.0";

const ISSUER = "https://token.actions.githubusercontent.com";
const AUDIENCE = "tripos-apk-upload";
const REPO = "mhsnlsy/tripos";
const WORKFLOW = `${REPO}/.github/workflows/android.yml@refs/heads/main`;
const FILES = new Set(["android/TripOS.apk", "android/version.json"]);
const jwks = createRemoteJWKSet(new URL(`${ISSUER}/.well-known/jwks`));

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
  const token = req.headers.get("x-github-oidc") ?? "";
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer: ISSUER, audience: AUDIENCE });
    if (payload.repository !== REPO || payload.ref !== "refs/heads/main" || payload.job_workflow_ref !== WORKFLOW) return json(403, { error: "not_allowed" });
  } catch {
    return json(401, { error: "bad_token" });
  }
  const { path } = (await req.json().catch(() => ({}))) as { path?: string };
  if (!path || !FILES.has(path)) return json(400, { error: "bad_path" });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data, error } = await admin.storage.from("downloads").createSignedUploadUrl(path, { upsert: true });
  if (error) return json(500, { error: "storage", message: error.message });
  return json(200, { signedUrl: data.signedUrl, path });
});
