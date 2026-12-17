// Public client configuration. Defaults point at the tripos Supabase project.
export const config = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL || "https://mmeiojixawycljfipney.supabase.co",
  supabaseKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_gBfYLi0wsuhZuMtgaOx7PA_09xqGKpB",
  apiUrl: process.env.NEXT_PUBLIC_API_URL ||
    // In production the Worker serves both the site and the API from one origin.
    (process.env.NODE_ENV === "production" ? "/v1" : "http://127.0.0.1:8787/v1"),
  /** Sign-in providers switched on in Supabase Auth, e.g. "google,apple" (Google is on by default). Empty hides the buttons. */
  oauthProviders: (process.env.NEXT_PUBLIC_OAUTH_PROVIDERS ?? "google").split(",").map((s) => s.trim()).filter((s): s is "google" | "apple" => s === "google" || s === "apple"),
};
