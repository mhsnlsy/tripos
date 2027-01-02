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
import { TellFriendHost } from "../components/friend";
import { ToastHost, usePalette } from "../components/ui";
import { loadExport, useImportRunner } from "../lib/google-import";
import { savePendingShare, type SharedFile } from "../lib/pending-share";
import { forgetReminders, useReminderSync } from "../lib/reminders";
import { supabase } from "../lib/supabase";
import { MAX_SCREENSHOTS } from "../lib/read-media";
import { isImportType } from "../modules/file-import/src";
import { mediaReader } from "../modules/media-reader/src";

// Refetch when the app comes back to the foreground, as a browser tab does on focus.
AppState.addEventListener("change", (s) => focusManager.setFocused(s === "active"));

/** What another app's Share menu sends goes to the incoming screen, which reads it and sends it for analysis. */
async function receive(p: SharedPayload | null) {
  if (p?.uris?.length) console.log(`TripOS: ${p.uris.length} pictures shared at once`);
  if (p?.uri && isImportType(p.mimeType)) {
    // An exported Google Maps list: read it now, while the other app's permission lasts, and show what's in it.
    const problem = await loadExport(p.uri);
    router.push({ pathname: "/import", params: problem ? { problem } : {} });
    return;
  }
  const text = [p?.subject, p?.text].filter(Boolean).join("\n").trim();
  let file: SharedFile | null = null;
  if (p?.uri && p.mimeType && mediaReader) {
    // The other app's permission to read the file ends with the share, so keep a private copy first.
    const path = await mediaReader.copyToCache(p.uri, p.mimeType).catch(() => null);
    if (path) file = { path, mime: p.mimeType };
  }
  // Several pictures at once (a batch of screenshots): keep a copy of each, up to MAX_SCREENSHOTS; one that can't be
  // copied is left out rather than spoiling the rest.
  const files: SharedFile[] = [];
  if (p?.uris?.length && mediaReader) {
    for (const uri of p.uris.slice(0, MAX_SCREENSHOTS)) {
      const path = await mediaReader.copyToCache(uri, p.mimeType ?? "image/jpeg").catch((e: unknown) => {
        console.warn(`TripOS: a shared picture could not be copied: ${e instanceof Error ? e.message.slice(0, 160) : "unknown"}`);
        return null;
      });
      if (path) files.push({ path, mime: p.mimeType ?? "image/jpeg" });
    }
  }
  if (files.length === 1 && !file) file = files.pop()!;
  if (!text && !file && !files.length) return;
  savePendingShare(text, file, files);
  router.push("/incoming");
}

/** Keeps the phone's reminders in step with the saved places, and carries on an unfinished import. A component of its own because it needs the query client. */
function ReminderSync() {
  useReminderSync();
  useImportRunner();
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => { if (event === "SIGNED_OUT") void forgetReminders(); });
    return () => data.subscription.unsubscribe();
  }, []);
  return null;
}

export default function RootLayout() {
  const c = usePalette();
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: 1 } } }));
  const [loaded, error] = useFonts({ Geist_400Regular, Geist_500Medium, Geist_600SemiBold });
  const ready = loaded || !!error;
  useEffect(() => {
    if (!ready) return;
    void receive(getInitialShare());
    return onShare((p) => { void receive(p); });
  }, [ready]);
  if (!ready) return <View style={{ flex: 1, backgroundColor: c.background }} />;
  return (
    <QueryClientProvider client={client}>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.background }, animation: "slide_from_right", animationDuration: 260, gestureEnabled: true }}>
        <Stack.Screen name="incoming" options={{ animation: "fade_from_bottom" }} />
        <Stack.Screen name="auth" options={{ animation: "fade_from_bottom" }} />
      </Stack>
      <ReminderSync />
      <TellFriendHost />
      <ToastHost />
    </QueryClientProvider>
  );
}
