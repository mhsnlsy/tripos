import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { useSendShare } from "../components/composer";
import { Button, Card, ErrorNote, LoadingState, Screen, T } from "../components/ui";
import { parseShared } from "../lib/api";
import { detectPlatform, hostOf, platformName } from "../lib/format";
import { hasPendingShare, takePendingShare } from "../lib/pending-share";
import { useSession } from "../lib/supabase";

/** Something arrived from another app's Share menu: send it for place finding, or keep it until sign-in. */
export default function Incoming() {
  const session = useSession();
  const [text, setText] = useState<string | null>(null);
  const started = useRef(false);
  const send = useSendShare(undefined, { replace: true });
  useEffect(() => {
    if (!session || started.current) return;
    started.current = true;
    const t = takePendingShare();
    setText(t);
    if (t) send.mutate(t);
  }, [session, send]);

  if (session === undefined) return <Screen><LoadingState /></Screen>;
  if (!session)
    return (
      <Screen back="Home" title="Sign in to find these places">
        <T tone="muted">TripOS kept what you shared. Sign in or create an account, and it will look for the places in it.</T>
        <Button label="Sign in" size="lg" block onPress={() => router.replace("/profile")} />
        <Button label="Create an account" variant="secondary" size="lg" block onPress={() => router.replace({ pathname: "/profile", params: { mode: "signup" } })} />
      </Screen>
    );
  if (!text && started.current && !send.isPending && !hasPendingShare())
    return (
      <Screen back="Home" title="Nothing to look at">
        <T tone="muted">The shared text was empty or more than a day old. Share it again, or paste it on Home.</T>
        <Button label="Go to Home" onPress={() => router.replace("/")} />
      </Screen>
    );
  const { sourceUrl } = parseShared(text ?? "");
  const kind = detectPlatform(text ?? "");
  return (
    <Screen back="Home" title={send.error ? "Couldn’t send it" : "Sending to TripOS…"}>
      <Card>
        <T size="label" tone="muted">{sourceUrl ? `${kind ? platformName[kind] ?? "Link" : "Link"} · ${hostOf(sourceUrl)}` : "Shared text"}</T>
        <T lines={4}>{text}</T>
      </Card>
      {send.isPending && <LoadingState label="Sending" />}
      <ErrorNote error={send.error} />
      {!!send.error && (
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button label="Try again" onPress={() => text && send.mutate(text)} />
          <Button label="Go to Home" variant="ghost" onPress={() => router.replace("/")} />
        </View>
      )}
    </Screen>
  );
}
