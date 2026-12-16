import "expo-sqlite/localStorage/install";
import { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";
import { createClient, type Session } from "@supabase/supabase-js";

// Public values. Defaults point at the tripos-dev Supabase project.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL || "https://kfohgadecdhhzwmikgwo.supabase.co";
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_6g--19waAF2x4g9cuqxg2Q_gK6ZN2Qw";

export const supabase = createClient(url, key, {
  auth: { storage: localStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
});

if (Platform.OS !== "web") {
  AppState.addEventListener("change", (state) => {
    if (state === "active") supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

/** undefined while the stored session is loading, null when signed out. */
export function useSession() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  return session;
}
