export type AppEnv = {
  Bindings: { APP_ENV?: string; SUPABASE_URL?: string; DATABASE_URL?: string };
  Variables: { requestId: string; userId: string };
};
