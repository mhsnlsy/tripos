// Public client configuration. Defaults point at the live TripOS project; a test build can point
// them at a local stand-in with EXPO_PUBLIC_* variables at build time.
export const config = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL || "https://mmeiojixawycljfipney.supabase.co",
  supabaseKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_gBfYLi0wsuhZuMtgaOx7PA_09xqGKpB",
  apiUrl: process.env.EXPO_PUBLIC_API_URL || "https://tripos.muhsinulusoy.dev/v1",
  webUrl: process.env.EXPO_PUBLIC_WEB_URL || "https://tripos.muhsinulusoy.dev",
  /** Sign-in providers switched on in Supabase Auth, e.g. "google,apple" (Google is on by default). Empty hides the buttons. */
  oauthProviders: String(process.env.EXPO_PUBLIC_OAUTH_PROVIDERS ?? "google").split(",").map((s: string) => s.trim()).filter((s): s is "google" | "apple" => s === "google" || s === "apple"),
  /** The emulator test can't wait for a Friday or for two minutes near a place: its build sets EXPO_PUBLIC_E2E=1. */
  reminderTest: process.env.EXPO_PUBLIC_E2E === "1" ? { dwellMs: 5_000, anyHour: true } : {},
  anyDayIsWeekend: process.env.EXPO_PUBLIC_E2E === "1",
};
