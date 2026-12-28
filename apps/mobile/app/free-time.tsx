import { useEffect, useMemo, useState } from "react";
import { Linking, Pressable, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { PlaceMap } from "../components/place-map";
import { Button, Card, CategoryIcon, Chip, EmptyState, ErrorState, IconButton, LoadingState, Notice, Screen, SignedIn, T, usePalette } from "../components/ui";
import { api, type Place } from "../lib/api";
import { categoryLabel, plural } from "../lib/format";
import { freeRoute, walkUrl } from "../lib/free-time";
import { byDistance, useNearby } from "../lib/nearby";
import { usePeople } from "../lib/people";
import { distanceLabel, minutesLabel } from "../lib/route";
import { useVisits } from "../lib/visits";

const TIMES = [60, 120, 180, 300];

/** "İki saatim var": a short walk through saved places around you that fits the time you have, back to where you are. */
function FreeTime() {
  const c = usePalette();
  const q = useQuery({ queryKey: ["places"], queryFn: () => api<{ items: Place[] }>("/places") });
  const near = useNearby();
  const visits = useVisits();
  const people = usePeople();
  const [minutes, setMinutes] = useState(120);
  const [left, setLeft] = useState<string[]>([]);
  const start = near.start;
  useEffect(() => { void start(); }, [start]);
  const here = near.state.status === "on" ? near.state.here : null;
  const pool = useMemo(() => (q.data?.items ?? []).filter((p) => !visits[p.id] && !left.includes(p.id)), [q.data, visits, left]);
  const route = useMemo(() => (here ? freeRoute(pool, here, minutes) : null), [pool, here, minutes]);
  const nearest = here && !route ? byDistance(pool, here)[0] : undefined;

  if (q.error) return <Screen back title="Ne kadar vaktin var?"><ErrorState error={q.error} onRetry={() => void q.refetch()} /></Screen>;
  return (
    <Screen back title="Ne kadar vaktin var?">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {TIMES.map((m) => <Chip key={m} label={m === 300 ? "Yarım gün" : `${m / 60} saat`} selected={minutes === m} onPress={() => { setMinutes(m); setLeft([]); }} />)}
      </ScrollView>
      {(q.isPending || near.state.status === "asking" || near.state.status === "off") && (
        <View><LoadingState label="Konumun alınıyor" /><T tone="muted" style={{ textAlign: "center" }}>Yakınındaki kayıtlı yerlere bakıyorum…</T></View>
      )}
      {near.state.status === "denied" && (
        <EmptyState icon="map-pin" title="Konumunu bilmem gerekiyor" body="Rota bulunduğun yerden başlar. Konumun sadece telefonunda kullanılır.">
          {near.state.canAskAgain ? <Button label="İzin ver" onPress={() => { void near.start(); }} /> : <Button label="Ayarları aç" icon="settings" onPress={() => { void Linking.openSettings(); }} />}
        </EmptyState>
      )}
      {near.state.status === "error" && (
        <EmptyState icon="map-pin" title="Konumun alınamadı" body="Telefonun konumu açık mı diye bakıp yeniden dene.">
          <Button label="Yeniden dene" icon="refresh-cw" onPress={() => { void near.start(); }} />
        </EmptyState>
      )}
      {here && q.data && !route && (
        <EmptyState icon="clock" title="Bu süreye sığan kayıtlı yer yok"
          body={nearest ? `En yakındaki ${nearest.p.name}, ${distanceLabel(nearest.m)} uzakta. Daha uzun bir süre seçebilirsin.` : "Gitmediğin, konumu bilinen kayıtlı yerin kalmadı."}>
          {!!left.length && <Button label="Çıkardıklarını geri al" variant="secondary" onPress={() => setLeft([])} />}
        </EmptyState>
      )}
      {route && (
        <>
          <T>{`${plural(route.stops.length, "durak")}, yaklaşık ${minutesLabel(route.total)}. Yürüme ve dönüş dahil.`}</T>
          <PlaceMap places={route.stops.map((s) => s.place)} numbered height={220} />
          <Card style={{ gap: 0 }}>
            {route.stops.map((s, i) => (
              <View key={s.place.id}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6, paddingLeft: 12 }}>
                  <Feather name="more-vertical" size={14} color={c.textFaint} />
                  <T size="label" tone="muted">{`${minutesLabel(Math.max(1, s.walk))} yürüme`}</T>
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <Pressable accessibilityRole="button" accessibilityLabel={`${s.place.name} sayfasını aç`} onPress={() => router.push(`/place/${s.place.id}`)}
                    style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12 }}>
                    <CategoryIcon category={s.place.category} large />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T weight="semibold" lines={1}>{`${i + 1}. ${s.place.name}`}</T>
                      <T size="label" tone="muted" lines={1}>
                        {[categoryLabel[s.place.category] ?? "Yer", `${minutesLabel(s.stay)} kal`, people.places[s.place.id] && `Öneren: ${people.places[s.place.id]}`].filter(Boolean).join(" · ")}
                      </T>
                    </View>
                  </Pressable>
                  <IconButton icon="x" label={`${s.place.name} olmasın`} onPress={() => setLeft((x) => [...x, s.place.id])} />
                </View>
              </View>
            ))}
          </Card>
          <Button label="Rotayı haritada aç" icon="navigation" size="lg" block onPress={() => { void Linking.openURL(walkUrl(route.stops.map((s) => s.place))); }} />
          <Notice>Süreler tahmini. Açılış saatlerini bilmiyorum, yola çıkmadan bakmanı öneririm.</Notice>
        </>
      )}
    </Screen>
  );
}
export default function Page() { return <SignedIn title="Ne kadar vaktin var?"><FreeTime /></SignedIn>; }
