"use client";
import { useEffect, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: 1 } } }));
  useEffect(() => {
    // Never show one account's cached data to the next.
    const { data } = supabase.auth.onAuthStateChange((event) => { if (event === "SIGNED_OUT") client.clear(); });
    return () => data.subscription.unsubscribe();
  }, [client]);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
