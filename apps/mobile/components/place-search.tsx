import { useState } from "react";
import { View } from "react-native";
import { useMutation } from "@tanstack/react-query";
import { api, type PlaceMatch } from "../lib/api";
import { Button, CategoryIcon, ErrorNote, Option, T, TextField } from "./ui";

export function PlaceSearch({ initial = "", onPick, busy }: { initial?: string; onPick: (m: PlaceMatch) => void; busy?: boolean }) {
  const [q, setQ] = useState(initial);
  const search = useMutation({ mutationFn: (query: string) => api<{ items: PlaceMatch[] }>(`/places/search?q=${encodeURIComponent(query)}`) });
  const go = () => { if (q.trim().length >= 2) search.mutate(q.trim()); };
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <TextField style={{ flex: 1 }} value={q} onChangeText={setQ} placeholder="Name of the place, city" accessibilityLabel="Search for a place"
          autoFocus returnKeyType="search" onSubmitEditing={go} />
        <Button label={search.isPending ? "…" : "Search"} onPress={go} disabled={search.isPending || q.trim().length < 2} />
      </View>
      <ErrorNote error={search.error} />
      {search.data?.items.length === 0 && <T tone="muted">No match. Try adding the city.</T>}
      {search.data?.items.map((m) => (
        <Option key={m.providerPlaceId} title={m.name} detail={m.address} leading={<CategoryIcon category={m.category} />} disabled={busy} onPress={() => onPick(m)} />
      ))}
      {!!search.data?.items.length && <T size="caption" tone="faint">Search results © OpenStreetMap contributors</T>}
    </View>
  );
}
