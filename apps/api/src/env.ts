export type AppEnv = {
  Bindings: { APP_ENV?: string; SUPABASE_URL?: string; DATABASE_URL?: string; WEB_BASE_URL?: string; SUPABASE_PUBLISHABLE_KEY?: string; AI?: import("./services/extract").AiBinding };
  Variables: { requestId: string; userId: string };
};
