// Public client configuration. Defaults point at the live TripOS project; a test build can point
// them at a local stand-in with EXPO_PUBLIC_* variables at build time.
export const config = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL || "https://mmeiojixawycljfipney.supabase.co",
  supabaseKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_gBfYLi0wsuhZuMtgaOx7PA_09xqGKpB",
  apiUrl: process.env.EXPO_PUBLIC_API_URL || "https://tripos.muhsinulusoy.dev/v1",
  webUrl: process.env.EXPO_PUBLIC_WEB_URL || "https://tripos.muhsinulusoy.dev",
};
