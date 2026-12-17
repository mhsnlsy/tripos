import { useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { PlaceMap } from "../../components/place-map";
import { Button, CategoryIcon, Chip, EmptyState, ErrorNote, List, LoadingState, Row, Screen, SignedIn, T, TextField } from "../../components/ui";
import { api, type Place } from "../../lib/api";
import { categoryLabel, plural } from "../../lib/format";

function MapView() {
  const q = useQuery({ queryKey: ["places"], queryFn: () => api<{ items: Place[] }>("/places") });
  const [text, setText] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const items = useMemo(() => q.data?.items ?? [], [q.data]);
  const cats = useMemo(() => {
    const n = new Map<string, number>();
    for (const p of items) n.set(p.category, (n.get(p.category) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  }, [items]);
  const needle = text.trim().toLocaleLowerCase();
  const shown = items.filter((p) => (!cat || p.category === cat)
    && (!needle || [p.name, p.city, p.address, p.country].some((v) => v?.toLocaleLowerCase().includes(needle))));

  if (q.isPending) return <Screen title="Map"><LoadingState /></Screen>;
  if (q.error) return <Screen title="Map"><ErrorNote error={q.error} /></Screen>;
  if (!items.length) return (
    <Screen title="Map">
      <EmptyState icon="map-pin" title="Your map fills up as you save" body="Share a post or paste a link, confirm the places, and they show up here.">
        <Button label="Find places" onPress={() => router.push("/")} />
      </EmptyState>
    </Screen>
  );
  return (
    <Screen title="Map" meta={shown.length === items.length ? plural(items.length, "place") : `${shown.length} of ${items.length}`} onRefresh={() => void q.refetch()} refreshing={q.isRefetching}>
      <PlaceMap places={shown} height={340} focus={focus} onSelect={setFocus} />
      <TextField value={text} onChangeText={setText} placeholder="Filter by name or city" accessibilityLabel="Filter places" />
      {cats.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          <Chip label="All" selected={!cat} onPress={() => setCat(null)} />
          {cats.map((k) => <Chip key={k} label={categoryLabel[k] ?? "Place"} selected={cat === k} onPress={() => setCat(cat === k ? null : k)} />)}
        </ScrollView>
      )}
      {shown.length ? (
        <List>
          {shown.map((p, i) => (
            <Row key={p.id} last={i === shown.length - 1} title={p.name} detail={[p.city, p.country].filter(Boolean).join(", ") || p.address}
              leading={<CategoryIcon category={p.category} />} onPress={() => router.push(`/place/${p.id}`)}
              trailing={focus === p.id ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: "#F0531C" }} /> : undefined} />
          ))}
        </List>
      ) : <T tone="muted">No saved place matches.</T>}
    </Screen>
  );
}
export default function Page() { return <SignedIn title="Map"><MapView /></SignedIn>; }
