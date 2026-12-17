export type AppEnv = {
  Bindings: { APP_ENV?: string; SUPABASE_URL?: string; DATABASE_URL?: string; WEB_BASE_URL?: string; SUPABASE_PUBLISHABLE_KEY?: string; AI?: import("./services/extract").AiBinding;
    /** Secret for the shared place-search cache (migration 0009). Optional: without it search works uncached. */
    GEOCODER_SECRET?: string; NOMINATIM_URL?: string; PHOTON_URL?: string };
  Variables: { requestId: string; userId: string };
};
