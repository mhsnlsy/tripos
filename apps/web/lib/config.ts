// Public client configuration. Defaults point at the tripos-dev Supabase project.
export const config = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL || "https://kfohgadecdhhzwmikgwo.supabase.co",
  supabaseKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_6g--19waAF2x4g9cuqxg2Q_gK6ZN2Qw",
  apiUrl: process.env.NEXT_PUBLIC_API_URL ||
    // In production the Worker serves both the site and the API from one origin.
    (process.env.NODE_ENV === "production" ? "/v1" : "http://127.0.0.1:8787/v1"),
};
