import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useSendShare } from "../components/composer";
import { Button, Card, ErrorNote, LoadingState, Notice, Screen, T, usePalette } from "../components/ui";
import { parseShared } from "../lib/api";
import { homeName, simpleHome } from "../lib/features";
import { detectPlatform, hostOf, platformName } from "../lib/format";
import { hasPendingShare, takePendingShare, type SharedFile } from "../lib/pending-share";
import { canReadMedia, composeShareText, readMedia, readScreenshots, readTikTokLink, type MediaStep } from "../lib/read-media";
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
  const [batch, setBatch] = useState<{ total: number; done: number; unreadable: number } | null>(null);
  const started = useRef(false);
  const send = useSendShare(undefined, { replace: true });

  useEffect(() => {
    if (!session || started.current) return;
    started.current = true;
    const pending = takePendingShare();
    setText(pending?.text ?? null);
    setFile(pending?.file ?? null);
    if (!pending) return;
    if (pending.files.length > 1) {
      // A batch of screenshots: read each on the phone, then send their words together for one list of places.
      setBatch({ total: pending.files.length, done: 0, unreadable: 0 });
      setPhase("screen");
      void readScreenshots(pending.files, (done) => setBatch((b) => b && { ...b, done })).then((r) => {
        setBatch({ total: pending.files.length, done: pending.files.length, unreadable: r.unreadable });
        const all = composeShareText(pending.text || `${r.read} ekran görüntüsü`, { spoken: "", onScreen: r.onScreen });
        if (!r.read || !all.trim()) { setPhase("empty"); return; }
        setComposed(all);
        setPhase("sending");
        send.mutate({ text: all, notes: `screenshots: ${r.read} read, ${r.unreadable} without text` });
      });
      return;
    }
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
      <Screen back={homeName} title="Bu yerleri bulmak için giriş yap">
        <T tone="muted">Paylaştığın içerik saklandı. Giriş yap ya da hesap oluştur, TripOS içindeki yerleri arasın.</T>
        <Button label="Giriş yap" size="lg" block onPress={() => router.replace("/profile")} />
        <Button label="Hesap oluştur" variant="secondary" size="lg" block onPress={() => router.replace({ pathname: "/profile", params: { mode: "signup" } })} />
      </Screen>
    );
  if (batch) {
    const failed = phase === "empty" || !!send.error;
    const reading = phase === "screen";
    return (
      <Screen back={homeName} title={phase === "empty" ? "Yazı bulunamadı" : send.error ? "Gönderilemedi" : "Ekran görüntüleri okunuyor…"}>
        <Card style={{ gap: 12 }}>
          <Step label={reading ? `Görseller okunuyor · ${batch.done}/${batch.total}` : `${batch.total} görsel okundu`} state={reading ? "now" : "done"} />
          <Step label="TripOS’a gönderiliyor" state={send.isSuccess ? "done" : phase === "sending" ? "now" : "todo"} />
        </Card>
        {phase === "empty" && <T tone="muted">Bu görsellerde yazı bulunamadı. Yerleri elle yazabilir ya da gönderinin bağlantısını paylaşabilirsin.</T>}
        {phase !== "empty" && !reading && batch.unreadable > 0 && (
          <Notice>{`${batch.unreadable} görselde okunacak yazı yoktu, onlar atlandı.`}</Notice>
        )}
        <ErrorNote error={send.error} />
        {failed && (
          <View style={{ flexDirection: "row", gap: 8 }}>
            {!!send.error && composed && <Button label="Yeniden dene" onPress={() => send.mutate(composed)} />}
            <Button label={simpleHome ? "Haritaya git" : "Ana sayfaya git"} variant={send.error ? "ghost" : "primary"} onPress={() => router.replace("/")} />
          </View>
        )}
      </Screen>
    );
  }
  if (!text && !file && started.current && !send.isPending && !hasPendingShare())
    return (
      <Screen back={homeName} title="Bakılacak bir şey yok">
        <T tone="muted">Paylaşılan içerik boş ya da bir günden eski. Yeniden paylaş ya da bağlantısını TripOS’a yapıştır.</T>
        <Button label={simpleHome ? "Haritaya git" : "Ana sayfaya git"} onPress={() => router.replace("/")} />
      </Screen>
    );

  if (file) {
    const isVideo = file.mime.startsWith("video/");
    const order: Phase[] = isVideo ? ["screen", "speech", "sending"] : ["screen", "sending"];
    const at = order.indexOf(phase);
    const state = (p: Phase) => (at < 0 ? "todo" : order.indexOf(p) < at ? "done" : order.indexOf(p) === at ? "now" : "todo");
    const failed = phase === "error" || phase === "empty" || !!send.error;
    return (
      <Screen back={homeName} title={failed ? (phase === "empty" ? "Yazı bulunamadı" : "Okunamadı") : isVideo ? "Video okunuyor…" : "Görsel okunuyor…"}>
        <Card style={{ gap: 12 }}>
          <Step label="Ekrandaki yazılar okunuyor" state={phase === "empty" ? "done" : state("screen")} />
          {isVideo && <Step label="Söylenenler dinleniyor" state={phase === "empty" ? "done" : state("speech")} />}
          <Step label="TripOS’a gönderiliyor" state={send.isSuccess ? "done" : state("sending")} />
        </Card>
        {phase === "empty" && (
          <T tone="muted">Bu {isVideo ? "videoda" : "görselde"} yazı ya da konuşma bulunamadı. Gönderinin bağlantısı varsa onu paylaş ya da yerleri elle yaz.</T>
        )}
        {problems.map((p) => <Notice key={p}>{p}</Notice>)}
        <ErrorNote error={readError ?? send.error} />
        {failed && (
          <View style={{ flexDirection: "row", gap: 8 }}>
            {!!send.error && composed && <Button label="Yeniden dene" onPress={() => send.mutate(composed)} />}
            <Button label={simpleHome ? "Haritaya git" : "Ana sayfaya git"} variant={send.error ? "ghost" : "primary"} onPress={() => router.replace("/")} />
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
    <Screen back={homeName} title={send.error ? "Gönderilemedi" : videoLink && phase !== "sending" ? "Video okunuyor…" : "TripOS’a gönderiliyor…"}>
      {videoLink && (
        <Card style={{ gap: 12 }}>
          <Step label="Video açılıyor" state={linkState("opening")} />
          <Step label="Ekrandaki yazılar okunuyor" state={linkState("screen")} />
          <Step label="Söylenenler dinleniyor" state={linkState("speech")} />
          <Step label="TripOS’a gönderiliyor" state={send.isSuccess ? "done" : linkState("sending")} />
        </Card>
      )}
      {problems.map((p) => <Notice key={p}>{p}</Notice>)}
      <Card>
        <T size="label" tone="muted">{sourceUrl ? `${kind ? platformName[kind] ?? "Bağlantı" : "Bağlantı"} · ${hostOf(sourceUrl)}` : "Paylaşılan metin"}</T>
        <T lines={4}>{text}</T>
      </Card>
      {send.isPending && !videoLink && <LoadingState label="Gönderiliyor" />}
      <ErrorNote error={send.error} />
      {!!send.error && (
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button label="Yeniden dene" onPress={() => text && send.mutate(text)} />
          <Button label={simpleHome ? "Haritaya git" : "Ana sayfaya git"} variant="ghost" onPress={() => router.replace("/")} />
        </View>
      )}
    </Screen>
  );
}
