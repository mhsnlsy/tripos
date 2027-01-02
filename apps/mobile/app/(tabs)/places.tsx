import { useMemo, useRef, useState } from "react";
import { FlatList, Linking, Pressable, ScrollView, SectionList, View, useWindowDimensions, type ViewToken } from "react-native";
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { radius, space } from "@tripos/design-system";
import { AddSheet } from "../../components/add-sheet";
import { ImportRow } from "../../components/import-row";
import { PlaceMap } from "../../components/place-map";
import { Button, CategoryIcon, Chip, EmptyState, ErrorState, LoadingState, Notice, Screen, Segmented, SignedIn, T, TextField, fill, useGradients, usePalette } from "../../components/ui";
import { api, type Place } from "../../lib/api";
import { CollectionsPanel } from "./collections";
import { categoryLabel, plural } from "../../lib/format";
import { simpleHome } from "../../lib/features";
import { useImport } from "../../lib/google-import";
import { usePeople } from "../../lib/people";
import { NEAR_M, byDistance, useNearby, walkLabel } from "../../lib/nearby";
import { distanceLabel } from "../../lib/route";

const where = (p: Place) => [p.city, p.country].filter(Boolean).join(", ") || p.address || "";

/** One place in the strip over the map: tap opens it, swiping to it shows it on the map. */
function PlaceCard({ p, width, focused, sub }: { p: Place; width: number; focused: boolean; sub?: string }) {
  const c = usePalette();
  const g = useGradients();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${p.name} sayfasını aç`} onPress={() => router.push(`/place/${p.id}`)}
      style={({ pressed }) => ({
        width, flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: radius.lg,
        backgroundColor: c.surface, borderWidth: 1, borderColor: focused ? c.accent : c.border, ...fill(g.surface),
        shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 4,
        transform: [{ scale: pressed ? 0.98 : 1 }],
      })}>
      <CategoryIcon category={p.category} large />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T weight="semibold" lines={1}>{p.name}</T>
        <T size="label" tone="muted" lines={1}>{sub ?? [categoryLabel[p.category] ?? "Yer", where(p)].filter(Boolean).join(" · ")}</T>
      </View>
      <Feather name="chevron-right" size={18} color={c.textFaint} />
    </Pressable>
  );
}

function PlacesView() {
  const c = usePalette();
  const g = useGradients();
  const { width } = useWindowDimensions();
  const q = useQuery({ queryKey: ["places"], queryFn: () => api<{ items: Place[] }>("/places") });
  const [mode, setMode] = useState<"map" | "list" | "collections">("map");
  const [text, setText] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const strip = useRef<FlatList<Place>>(null);
  const items = useMemo(() => q.data?.items ?? [], [q.data]);
  const cats = useMemo(() => {
    const n = new Map<string, number>();
    for (const p of items) n.set(p.category, (n.get(p.category) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  }, [items]);
  const needle = text.trim().toLocaleLowerCase();
  const people = usePeople();
  // An import in progress, or one with places waiting for an answer, stays in sight here.
  const importing = useImport()?.phase === "run";
  const near = useNearby();
  const here = near.state.status === "on" ? near.state.here : null;
  const matching = useMemo(() => items.filter((p) => (!cat || p.category === cat)
    && (!needle || [p.name, p.city, p.address, p.country, people.places[p.id]].some((v) => v?.toLocaleLowerCase().includes(needle)))), [items, cat, needle, people]);
  // "Yakınımda": only the places within a walk, nearest first, each with how far it is.
  const ranked = useMemo(() => (here ? byDistance(matching, here) : []), [matching, here]);
  const distance = useMemo(() => new Map(ranked.map((r) => [r.p.id, r.m])), [ranked]);
  const shown = useMemo(() => (here ? ranked.filter((r) => r.m <= NEAR_M).map((r) => r.p) : matching), [here, ranked, matching]);
  const nearest = here && !shown.length ? ranked[0] : undefined;
  const nearOn = near.state.status !== "off";
  // The list groups places by city, biggest first, so the library reads like the trips it came from.
  const sections = useMemo(() => {
    if (here) return shown.length ? [{ title: "Yakınında", data: shown }] : [];
    const g = new Map<string, Place[]>();
    for (const p of shown) { const k = p.city || p.country || "Diğer yerler"; g.set(k, [...(g.get(k) ?? []), p]); }
    return [...g.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).map(([title, data]) => ({ title, data }));
  }, [shown, here]);
  const cardWidth = Math.min(width - space.lg * 2 - 28, 360);
  const step = cardWidth + space.sm;
  const onViewable = useRef(({ viewableItems }: { viewableItems: ViewToken<Place>[] }) => {
    const first = viewableItems.find((v) => v.isViewable)?.item;
    if (first) setFocus(first.id);
  }).current;
  const pick = (id: string) => {
    setFocus(id);
    const i = shown.findIndex((p) => p.id === id);
    if (i >= 0) strip.current?.scrollToOffset({ offset: i * step, animated: true });
  };

  if (q.isPending) return <Screen title="Yerlerim"><LoadingState /></Screen>;
  if (q.error) return <Screen title="Yerlerim"><ErrorState error={q.error} onRetry={() => void q.refetch()} /></Screen>;
  if (!items.length) return (
    <Screen title="Yerlerim">
      <EmptyState icon="map-pin" title="Kaydettiğin yerler burada toplanır" body="Bir videoyu ya da gönderiyi TripOS'a paylaş, bulunan yerlerden istediklerini kaydet. Hepsi burada haritada ve listede görünür.">
        <Button label={simpleHome ? "Yer ekle" : "Bir gönderi paylaş"} icon={simpleHome ? "plus" : "share"} onPress={() => { if (simpleHome) setAdding(true); else router.push("/"); }} />
      </EmptyState>
      <ImportRow />
      {adding && <AddSheet map={null} onClose={() => setAdding(false)} />}
    </Screen>
  );

  const filters = (
    <View style={{ gap: space.sm, paddingHorizontal: space.lg }}>
      <TextField value={text} onChangeText={setText} placeholder="Yerlerinde ara" accessibilityLabel="Yerlerde ara" returnKeyType="search" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 6 }}>
        <Chip label="Yakınımda" selected={nearOn} onPress={() => { if (nearOn) near.stop(); else void near.start(); }} />
        {cats.length > 1 && (
          <>
            {/* Yakınımda is where; the chips after the line are what kind of place, so "all kinds" reads as its own choice. */}
            <View style={{ width: 1, alignSelf: "stretch", marginVertical: 6, marginHorizontal: 4, backgroundColor: c.border }} />
            <Chip label="Tüm türler" selected={!cat} onPress={() => setCat(null)} />
            {cats.map((k) => <Chip key={k} label={categoryLabel[k] ?? "Yer"} selected={cat === k} onPress={() => setCat(cat === k ? null : k)} />)}
          </>
        )}
      </ScrollView>
      {near.state.status === "asking" && <T size="label" tone="muted">Konumun alınıyor…</T>}
      {near.state.status === "denied" && (
        <Notice>
          {near.state.canAskAgain
            ? "Konum izni verilmedi. Yakınındaki yerleri görmek için Yakınımda'ya yeniden dokunup izin verebilirsin."
            : "Konum izni kapalı. Yakınındaki yerleri görmek için telefonun ayarlarından TripOS'a konum izni verebilirsin."}
        </Notice>
      )}
      {near.state.status === "denied" && !near.state.canAskAgain && (
        <Button label="Ayarları aç" icon="settings" size="sm" variant="secondary" onPress={() => { void Linking.openSettings(); }} />
      )}
      {near.state.status === "error" && <Notice>Konumun şu an alınamadı. Konumun açık mı diye bakıp Yakınımda'ya yeniden dokunabilirsin.</Notice>}
      {here && !shown.length && (
        <T size="label" tone="muted">
          {nearest ? `${distanceLabel(NEAR_M)} içinde kayıtlı yerin yok. En yakını ${nearest.p.name}, ${distanceLabel(nearest.m)} uzakta.` : "Konumu bilinen kayıtlı yerin yok."}
        </T>
      )}
    </View>
  );

  return (
    <Screen title="Yerlerim" pad={false} scroll={false}
      actions={simpleHome ? <Button label="Yer ekle" icon="plus" size="sm" onPress={() => setAdding(true)} /> : undefined}
      meta={here ? `Yakınında ${plural(shown.length, "yer")}` : shown.length === items.length ? plural(items.length, "yer") : `${items.length} yerden ${shown.length} tanesi`}>
      <View style={{ paddingHorizontal: space.lg }}>
        <Segmented value={mode} onChange={setMode} options={[["map", "Harita"], ["list", "Liste"], ["collections", "Koleksiyon"]]} />
      </View>
      {adding && <AddSheet map={null} onClose={() => setAdding(false)} />}
      {importing && <View style={{ paddingHorizontal: space.lg, marginTop: space.sm }}><ImportRow /></View>}
      {mode !== "collections" && <View style={{ marginTop: space.sm }}>{filters}</View>}
      {mode === "collections" ? (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl }}>
          <CollectionsPanel />
        </ScrollView>
      ) : mode === "map" ? (
        <View style={{ flex: 1, marginTop: space.md }}>
          <PlaceMap places={shown} focus={focus} onSelect={pick} popups={false} height="100%" style={{ borderRadius: 0, borderWidth: 0, borderTopWidth: 1 }} />
          {!!shown.length && (
            <FlatList ref={strip} data={shown} keyExtractor={(p) => p.id} horizontal showsHorizontalScrollIndicator={false}
              style={{ position: "absolute", left: 0, right: 0, bottom: space.md, flexGrow: 0, height: 84 }}
              contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.sm }}
              snapToInterval={step} decelerationRate="fast" getItemLayout={(_d, i) => ({ length: step, offset: step * i, index: i })}
              onViewableItemsChanged={onViewable} viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
              renderItem={({ item }) => <PlaceCard p={item} width={cardWidth} focused={focus === item.id} sub={distance.has(item.id) && here ? walkLabel(distance.get(item.id)!) : undefined} />} />
          )}
          {!shown.length && !here && (
            <View pointerEvents="none" style={{ position: "absolute", left: space.lg, right: space.lg, bottom: space.lg, padding: 12, borderRadius: radius.md, backgroundColor: c.surface }}>
              <T tone="muted" style={{ textAlign: "center" }}>Aramana uyan yer yok.</T>
            </View>
          )}
        </View>
      ) : (
        <SectionList sections={sections} keyExtractor={(p) => p.id} stickySectionHeadersEnabled={false} keyboardShouldPersistTaps="handled"
          style={{ marginTop: space.sm }} contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.xxl }}
          ListEmptyComponent={here ? null : <T tone="muted" style={{ marginTop: space.md }}>Aramana uyan yer yok.</T>}
          renderSectionHeader={({ section }) => (
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, paddingTop: space.lg, paddingBottom: space.sm }}>
              <T size="title" weight="semibold">{section.title}</T>
              <T size="label" tone="muted">{section.data.length}</T>
            </View>
          )}
          renderItem={({ item, index, section }) => (
            <Pressable accessibilityRole="button" onPress={() => router.push(`/place/${item.id}`)}
              style={({ pressed }) => ({
                flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: space.md,
                backgroundColor: pressed ? c.surfaceMuted : c.surface, ...fill(pressed ? g.surfacePressed : g.surface), borderColor: c.border, borderLeftWidth: 1, borderRightWidth: 1,
                borderTopWidth: index === 0 ? 1 : 0, borderBottomWidth: 1,
                borderTopLeftRadius: index === 0 ? radius.lg : 0, borderTopRightRadius: index === 0 ? radius.lg : 0,
                borderBottomLeftRadius: index === section.data.length - 1 ? radius.lg : 0, borderBottomRightRadius: index === section.data.length - 1 ? radius.lg : 0,
              })}>
              <CategoryIcon category={item.category} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T weight="medium" lines={1}>{item.name}</T>
                <T size="label" tone="muted" lines={1}>
                  {distance.has(item.id) && here ? walkLabel(distance.get(item.id)!) : [categoryLabel[item.category] ?? "Yer", item.address].filter(Boolean).join(" · ")}
                </T>
              </View>
              <Feather name="chevron-right" size={16} color={c.textFaint} />
            </Pressable>
          )} />
      )}
    </Screen>
  );
}
export default function Page() { return <SignedIn title="Yerlerim"><PlacesView /></SignedIn>; }
