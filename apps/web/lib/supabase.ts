"use client";
import { useEffect, useState } from "react";
import { createClient, type Session } from "@supabase/supabase-js";
import { config } from "./config";
import { demoSession, isDemo } from "./demo";

export const supabase = createClient(config.supabaseUrl, config.supabaseKey);

/** undefined while the stored session is loading, null when signed out. */
export function useSession() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    if (isDemo()) { setSession(demoSession); return; }
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  return session;
}
