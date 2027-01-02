import { useEffect, useRef, useState } from "react";
import { View, type TextInput } from "react-native";
import { useMutation } from "@tanstack/react-query";
import { api, type PlaceMatch } from "../lib/api";
import { Button, CategoryIcon, ErrorNote, Option, T, TextField } from "./ui";

export function PlaceSearch({ initial = "", onPick, busy }: { initial?: string; onPick: (m: PlaceMatch) => void; busy?: boolean }) {
  const [q, setQ] = useState(initial);
  const search = useMutation({ mutationFn: (query: string) => api<{ items: PlaceMatch[] }>(`/places/search?q=${encodeURIComponent(query)}`) });
  // The keyboard waits until the sheet around this has settled; both moving at once makes the map behind stutter.
  const input = useRef<TextInput>(null);
  useEffect(() => { const t = setTimeout(() => input.current?.focus(), 450); return () => clearTimeout(t); }, []);
  const go = () => { if (q.trim().length >= 2) search.mutate(q.trim()); };
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <TextField ref={input} style={{ flex: 1 }} value={q} onChangeText={setQ} placeholder="Yerin adı ve şehir" accessibilityLabel="Yer ara"
          returnKeyType="search" onSubmitEditing={go} />
        <Button label={search.isPending ? "…" : "Ara"} onPress={go} disabled={search.isPending || q.trim().length < 2} />
      </View>
      <ErrorNote error={search.error} />
      {search.data?.items.length === 0 && <T tone="muted">Sonuç yok. Şehrin adını da eklemeyi dene.</T>}
      {search.data?.items.map((m) => (
        <Option key={m.providerPlaceId} title={m.name} detail={m.address} leading={<CategoryIcon category={m.category} />} disabled={busy} onPress={() => onPick(m)} />
      ))}
      {!!search.data?.items.length && <T size="caption" tone="faint">Arama sonuçları © OpenStreetMap katkıcıları</T>}
    </View>
  );
}
