import { useEffect, useState } from "react";
import { Pressable, Share, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { radius } from "@tripos/design-system";
import { api, shareUrl } from "../lib/api";
import { Button, ErrorNote, IconButton, IconTile, LoadingState, Sheet, T, fill, useGradients, usePalette } from "./ui";

type Kind = "trip" | "collection";
const base = (kind: Kind, id: string) => `/${kind === "trip" ? "trips" : "collections"}/${id}/share`;

/** Header button: shows whether the link is on. Hidden when sharing can't be reached. */
export function ShareButton({ kind, id, onPress }: { kind: Kind; id: string; onPress: () => void }) {
  const c = usePalette();
  const q = useQuery({ queryKey: ["share", kind, id], retry: 1, queryFn: () => api<{ token: string | null }>(base(kind, id)) });
  if (!q.isSuccess) return null;
  return <IconButton bordered icon="share-2" label={q.data.token ? `Share ${kind}, link is on` : `Share ${kind}`} tint={q.data.token ? c.accent : undefined} onPress={onPress} />;
}

function Switch({ on, disabled, onPress }: { on: boolean; disabled?: boolean; onPress: () => void }) {
  const c = usePalette();
  const g = useGradients();
  return (
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: on, disabled }} accessibilityLabel="Link sharing" disabled={disabled} onPress={onPress}
      style={{ width: 46, height: 28, borderRadius: 14, padding: 3, backgroundColor: on ? c.accent : c.borderStrong, opacity: disabled ? 0.6 : 1, ...fill(on ? g.accent : undefined), alignItems: on ? "flex-end" : "flex-start" }}>
      <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: "#FFFFFF" }} />
    </Pressable>
  );
}

export function ShareSheet({ kind, id, title, onClose }: { kind: Kind; id: string; title: string; onClose: () => void }) {
  const c = usePalette();
  const g = useGradients();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["share", kind, id], queryFn: () => api<{ token: string | null }>(base(kind, id)) });
  const set = useMutation({
    mutationFn: (enabled: boolean) => api<{ token: string | null }>(base(kind, id), "PUT", { enabled }),
    onSuccess: (r) => qc.setQueryData(["share", kind, id], r),
  });
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(false), 1800); return () => clearTimeout(t); }, [copied]);
  const token = q.data?.token ?? null;
  const url = token ? shareUrl(token) : "";
  const noun = kind === "trip" ? "trip" : "collection";
  return (
    <Sheet title={`Share “${title}”`} onClose={onClose}>
      {q.isPending ? <LoadingState /> : (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <IconTile icon="link" size={40} />
            <View style={{ flex: 1 }}>
              <T weight="medium">Anyone with the link can view</T>
              <T size="label" tone="muted">{token ? `They see this ${noun} without an account. They can’t change anything.` : `Off. Only you can see this ${noun}.`}</T>
            </View>
            <Switch on={!!token} disabled={set.isPending} onPress={() => set.mutate(!token)} />
          </View>
          {token && (
            <>
              <View style={{ borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, padding: 12, ...fill(g.surface) }}>
                <T size="label" selectable lines={2}>{url}</T>
              </View>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Button label={copied ? "Copied" : "Copy link"} icon={copied ? "check" : "copy"} onPress={() => { void Clipboard.setStringAsync(url).then(() => setCopied(true)); }} />
                <Button label="Send with…" icon="send" variant="secondary" onPress={() => { void Share.share({ message: url, title }); }} />
              </View>
            </>
          )}
          <T size="caption" tone="muted">
            {kind === "trip" ? "The link shows days, stops, stop notes and the map. Your trip notes stay private." : "The link shows places, your place notes and the map."}
            {" "}Turning it off stops the link working right away; turning it on again makes a new one.
          </T>
        </>
      )}
      <ErrorNote error={set.error ?? q.error} />
    </Sheet>
  );
}
