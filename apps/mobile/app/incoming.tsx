import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useSendShare } from "../components/composer";
import { Button, Card, ErrorNote, LoadingState, Notice, Screen, T, usePalette } from "../components/ui";
import { parseShared } from "../lib/api";
import { detectPlatform, hostOf, platformName } from "../lib/format";
import { hasPendingShare, takePendingShare, type SharedFile } from "../lib/pending-share";
import { canReadMedia, composeShareText, readMedia, readTikTokLink, type MediaStep } from "../lib/read-media";
import { useSession } from "../lib/supabase";

type Phase = "idle" | MediaStep | "sending" | "empty" | "error";

function Step({ label, state }: { label: string; state: "todo" | "now" | "done" }) {
  const c = usePalette();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Feather name={state === "done" ? "check-circle" : state === "now" ? "loader" : "circle"} size={16} color={state === "todo" ? c.textFaint : c.accent} />
      <T tone={state === "todo" ? "muted" : "default"}>{label}</T>
    </View>
  );
}

/** Something arrived from another app's Share menu: read it, send it for place finding, or keep it until sign-in. */
export default function Incoming() {
  const session = useSession();
  const [text, setText] = useState<string | null>(null);
  const [file, setFile] = useState<SharedFile | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [problems, setProblems] = useState<string[]>([]);
  const [readError, setReadError] = useState<unknown>(null);
  const [composed, setComposed] = useState<string | null>(null);
  const [videoLink, setVideoLink] = useState(false);
  const started = useRef(false);
  const send = useSendShare(undefined, { replace: true });

  useEffect(() => {
    if (!session || started.current) return;
    started.current = true;
    const pending = takePendingShare();
    setText(pending?.text ?? null);
    setFile(pending?.file ?? null);
    if (!pending) return;
    if (!pending.file) {
      const { sourceUrl } = parseShared(pending.text);
      // A TikTok link: open the video on the phone and read it too. If that fails, the link goes as it is.
      if (sourceUrl && canReadMedia && detectPlatform(sourceUrl) === "tiktok") {
        setVideoLink(true);
        void readTikTokLink(sourceUrl, setPhase)
          .catch((e: unknown) => ({ pageUrl: null, details: "", reading: null, notes: `reader threw: ${e instanceof Error ? e.message.slice(0, 120) : "unknown"}` }))
          .then((r) => {
            const withPage = r?.pageUrl ? pending.text.split(sourceUrl).join(r.pageUrl) : pending.text;
            const shared = [withPage, r?.details].filter(Boolean).join("\n");
            const all = r?.reading ? composeShareText(shared, r.reading) : shared;
            if (r?.reading) setProblems(r.reading.problems);
            setComposed(all);
            setPhase("sending");
            send.mutate({ text: all, notes: `phone reader: ${r?.notes || "no answer"}` });
          });
        return;
      }
      setComposed(pending.text);
      setPhase("sending");
      // Says why the phone didn't open the post itself, without any of its content.
      send.mutate({ text: pending.text, notes: `share menu: ${sourceUrl ? detectPlatform(sourceUrl) : "no link"}${canReadMedia ? "" : ", no phone reader"}` });
      return;
    }
    readMedia(pending.file, setPhase)
      .then((r) => {
        setProblems(r.problems);
        const all = composeShareText(pending.text, r);
        if (!all.trim()) { setPhase("empty"); return; }
        setComposed(all);
        setPhase("sending");
        send.mutate(all);
      })
      .catch((err: unknown) => { setReadError(err); setPhase("error"); });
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
  if (!text && !file && started.current && !send.isPending && !hasPendingShare())
    return (
      <Screen back="Home" title="Nothing to look at">
        <T tone="muted">What was shared was empty or more than a day old. Share it again, or paste it on Home.</T>
        <Button label="Go to Home" onPress={() => router.replace("/")} />
      </Screen>
    );

  if (file) {
    const isVideo = file.mime.startsWith("video/");
    const order: Phase[] = isVideo ? ["screen", "speech", "sending"] : ["screen", "sending"];
    const at = order.indexOf(phase);
    const state = (p: Phase) => (at < 0 ? "todo" : order.indexOf(p) < at ? "done" : order.indexOf(p) === at ? "now" : "todo");
    const failed = phase === "error" || phase === "empty" || !!send.error;
    return (
      <Screen back="Home" title={failed ? (phase === "empty" ? "No words found" : "Couldn’t read it") : isVideo ? "Reading the video…" : "Reading the picture…"}>
        <Card style={{ gap: 12 }}>
          <Step label="Reading the words on screen" state={phase === "empty" ? "done" : state("screen")} />
          {isVideo && <Step label="Listening to what’s said" state={phase === "empty" ? "done" : state("speech")} />}
          <Step label="Sending to TripOS" state={send.isSuccess ? "done" : state("sending")} />
        </Card>
        {phase === "empty" && (
          <T tone="muted">TripOS couldn’t find any words or speech in this {isVideo ? "video" : "picture"}. If you have the link to the post, share that instead, or type the places on Home.</T>
        )}
        {problems.map((p) => <Notice key={p}>{p}</Notice>)}
        <ErrorNote error={readError ?? send.error} />
        {failed && (
          <View style={{ flexDirection: "row", gap: 8 }}>
            {!!send.error && composed && <Button label="Try again" onPress={() => send.mutate(composed)} />}
            <Button label="Go to Home" variant={send.error ? "ghost" : "primary"} onPress={() => router.replace("/")} />
          </View>
        )}
      </Screen>
    );
  }

  const { sourceUrl } = parseShared(text ?? "");
  const kind = detectPlatform(text ?? "");
  const linkOrder: Phase[] = ["opening", "screen", "speech", "sending"];
  const linkAt = linkOrder.indexOf(phase);
  const linkState = (p: Phase) => (linkAt < 0 ? "todo" : linkOrder.indexOf(p) < linkAt ? "done" : linkOrder.indexOf(p) === linkAt ? "now" : "todo");
  return (
    <Screen back="Home" title={send.error ? "Couldn’t send it" : videoLink && phase !== "sending" ? "Reading the video…" : "Sending to TripOS…"}>
      {videoLink && (
        <Card style={{ gap: 12 }}>
          <Step label="Opening the video" state={linkState("opening")} />
          <Step label="Reading the words on screen" state={linkState("screen")} />
          <Step label="Listening to what’s said" state={linkState("speech")} />
          <Step label="Sending to TripOS" state={send.isSuccess ? "done" : linkState("sending")} />
        </Card>
      )}
      {problems.map((p) => <Notice key={p}>{p}</Notice>)}
      <Card>
        <T size="label" tone="muted">{sourceUrl ? `${kind ? platformName[kind] ?? "Link" : "Link"} · ${hostOf(sourceUrl)}` : "Shared text"}</T>
        <T lines={4}>{text}</T>
      </Card>
      {send.isPending && !videoLink && <LoadingState label="Sending" />}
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
