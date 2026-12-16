export type AppEnv = {
  Bindings: { APP_ENV?: string; SUPABASE_URL?: string; DATABASE_URL?: string; WEB_BASE_URL?: string; SUPABASE_PUBLISHABLE_KEY?: string };
  Variables: { requestId: string; userId: string };
};
