import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as ImagePicker from "expo-image-picker";
import { randomUUID } from "expo-crypto";
import { useMutation } from "@tanstack/react-query";
import { radius } from "@tripos/design-system";
import { createShare, parseShared } from "../lib/api";
import { addLinkDetails } from "../lib/link-details";
import { detectPlatform, platformName } from "../lib/format";
import { savePendingShare } from "../lib/pending-share";
import { canReadMedia } from "../lib/read-media";
import { mediaReader } from "../modules/media-reader/src";
import { Button, Chip, ErrorNote, IconButton, T, TextField, fill, useGradients, usePalette } from "./ui";

export const EXAMPLES = [
  { label: "Karaköy’de kahvaltı", text: "Karaköy’de en iyi kahvaltı: serpme kahvaltı için Namlı Gurme, sonra Karaköy Güllüoğlu’nda baklava." },
  { label: "Arkadaştan Lizbon önerileri", text: "Ana’nın Lizbon önerileri: öğle yemeği için Time Out Market, gün batımı için Miradouro da Senhora do Monte, pastéis için Manteigaria." },
  { label: "Kyoto’da bir sabah", text: "Saat 7’den önce Fushimi Inari’ye git, sonra yürüyerek Vermillion Cafe’ye in." },
];

/** Same content => same key, so a retry after a dropped response cannot create a second job. */
export function useSendShare(onDone?: () => void, { replace = false }: { replace?: boolean } = {}) {
  const attempt = useRef<{ value: string; key: string } | null>(null);
  return useMutation({
    // notes: what the phone saw while reading a link, kept with the share to trace failed reads.
    mutationFn: (sent: string | { text: string; notes?: string }) => {
      const raw = typeof sent === "string" ? sent : sent.text;
      const notes = typeof sent === "string" ? undefined : sent.notes || undefined;
      if (attempt.current?.value !== raw) attempt.current = { value: raw, key: randomUUID() };
      const key = attempt.current.key;
      return addLinkDetails({ ...parseShared(raw), notes }).then((input) => createShare(input, key));
    },
    onSuccess: (id) => {
      onDone?.();
      // From the share screen, swap it for the results so Back leads Home, not to a finished "Sending…" page.
      if (replace) router.replace(`/analysis/${id}`);
      else router.push(`/analysis/${id}`);
    },
  });
}

/** The paste box: a link, a caption or a friend's notes go in, places come out. */
export function Composer({ examples, autoFocus, onLeave }: { examples?: boolean; autoFocus?: boolean; /** Called just before another screen opens, so a sheet around it can close. */ onLeave?: () => void }) {
  const c = usePalette();
  const g = useGradients();
  const [value, setValue] = useState("");
  const send = useSendShare(() => { setValue(""); onLeave?.(); });
  const kind = detectPlatform(value);
  const submit = () => {
    const text = value.trim();
    if (!text || send.isPending) return;
    // A pasted TikTok link is read like one from the Share menu: the phone opens the video too (see app/incoming.tsx).
    if (canReadMedia && kind === "tiktok") {
      savePendingShare(text);
      setValue("");
      onLeave?.();
      router.push("/incoming");
      return;
    }
    send.mutate(text);
  };
  const paste = async () => { const t = await Clipboard.getStringAsync().catch(() => ""); if (t) setValue(t); };
  const [picking, setPicking] = useState(false);
  const [pickError, setPickError] = useState<unknown>(null);
  // A saved reel or TikTok, or a screenshot: read on the phone, then sent like a share (see app/incoming.tsx).
  const pick = async () => {
    if (!mediaReader) return;
    setPickError(null);
    setPicking(true);
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["videos", "images"], allowsMultipleSelection: false, quality: 1 });
      const asset = res.canceled ? null : res.assets[0];
      if (!asset) return;
      const mime = asset.mimeType ?? (asset.type === "video" ? "video/mp4" : "image/jpeg");
      const path = await mediaReader.copyToCache(asset.uri, mime);
      savePendingShare(value.trim(), { path, mime });
      setValue("");
      onLeave?.();
      router.push("/incoming");
    } catch (err) {
      setPickError(err instanceof Error ? new Error(`Dosya açılamadı. ${err.message}`) : err);
    } finally {
      setPicking(false);
    }
  };
  return (
    <View style={{ gap: 10 }}>
      <View style={{ borderRadius: radius.lg, borderWidth: 1, borderColor: c.borderStrong, backgroundColor: c.surface, padding: 6, gap: 6, ...fill(g.surface) }}>
        <TextField multiline value={value} onChangeText={setValue} maxLength={10000} editable={!send.isPending} autoFocus={autoFocus}
          placeholder="TikTok, Instagram ya da YouTube bağlantısı, bir yazı ya da yer listesi yapıştır" accessibilityLabel="Yer aranacak bağlantı ya da metin"
          style={{ borderWidth: 0, minHeight: 72, maxHeight: 160, backgroundColor: "transparent", paddingHorizontal: 10, textAlignVertical: "top" }} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 4, paddingBottom: 2 }}>
          {value ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flex: 1, paddingLeft: 6 }}>
              <Feather name={kind === "text" ? "file-text" : "link-2"} size={13} color={kind ? c.accent : c.textFaint} />
              <T size="label" tone={kind ? "accent" : "faint"} lines={1}>{kind ? platformName[kind] ?? "Web bağlantısı" : "Bağlantı ya da metin"}</T>
            </View>
          ) : (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 2, flex: 1 }}>
              <Button label="Yapıştır" icon="clipboard" size="sm" variant="ghost" onPress={() => { void paste(); }} />
              {canReadMedia && <Button label="Video" icon="film" size="sm" variant="ghost" busy={picking} accessibilityLabel="Video ya da ekran görüntüsü seç" onPress={() => { void pick(); }} />}
            </View>
          )}
          {!!value && canReadMedia && <IconButton icon="film" label="Video ya da ekran görüntüsü seç" disabled={picking} onPress={() => { void pick(); }} />}
          <Pressable accessibilityRole="button" accessibilityLabel="Yerleri bul" accessibilityState={{ disabled: !value.trim() || send.isPending }}
            disabled={!value.trim() || send.isPending} onPress={submit}
            style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center",
              backgroundColor: value.trim() ? c.accent : c.surfaceMuted, transform: [{ scale: pressed ? 0.94 : 1 }] })}>
            {send.isPending ? <ActivityIndicator size="small" color="#fff" /> : <Feather name="arrow-up" size={19} color={value.trim() ? "#fff" : c.textFaint} />}
          </Pressable>
        </View>
      </View>
      <ErrorNote error={send.error ?? pickError} />
      {examples && !value && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
          <T size="label" tone="muted">Dene:</T>
          {EXAMPLES.map((x) => <Chip key={x.label} label={x.label} onPress={() => setValue(x.text)} />)}
        </View>
      )}
    </View>
  );
}
