import { useEffect, useState } from "react";
import { AppState, View } from "react-native";
import { router, Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { Geist_400Regular } from "@expo-google-fonts/geist/400Regular";
import { Geist_500Medium } from "@expo-google-fonts/geist/500Medium";
import { Geist_600SemiBold } from "@expo-google-fonts/geist/600SemiBold";
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getInitialShare, onShare, type SharedPayload } from "../modules/share-intent/src";
import { usePalette } from "../components/ui";
import { savePendingShare } from "../lib/pending-share";

// Refetch when the app comes back to the foreground, as a browser tab does on focus.
AppState.addEventListener("change", (s) => focusManager.setFocused(s === "active"));

/** Text shared from another app's Share menu goes to the incoming screen, which sends it for analysis. */
function receive(p: SharedPayload | null) {
  const text = [p?.subject, p?.text].filter(Boolean).join("\n").trim();
  if (!text) return false;
  savePendingShare(text);
  router.push("/incoming");
  return true;
}

export default function RootLayout() {
  const c = usePalette();
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: 1 } } }));
  const [loaded, error] = useFonts({ Geist_400Regular, Geist_500Medium, Geist_600SemiBold });
  const ready = loaded || !!error;
  useEffect(() => {
    if (!ready) return;
    receive(getInitialShare());
    return onShare(receive);
  }, [ready]);
  if (!ready) return <View style={{ flex: 1, backgroundColor: c.background }} />;
  return (
    <QueryClientProvider client={client}>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.background } }} />
    </QueryClientProvider>
  );
}
