import { Linking, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Button, Card, CategoryIcon, EmptyState, ErrorState, LoadingState, Screen, T } from "../../components/ui";
import { getShared, type SharedPlace } from "../../lib/api";
import { homeName } from "../../lib/features";
import { categoryLabel, mapsPlaceUrl, plural } from "../../lib/format";

/** Opens https://tripos.muhsinulusoy.dev/s/<token> links in the app: a read-only trip or collection. */
export default function SharedLink() {
  const { token = "" } = useLocalSearchParams<{ token: string }>();
  const valid = /^[A-Za-z0-9_-]{24,64}$/.test(token);
  const q = useQuery({ queryKey: ["shared", token], queryFn: () => getShared(token), enabled: valid, retry: 1 });

  if (!valid || q.data === null) {
    return (
      <Screen back={homeName}>
        <EmptyState icon="link-2" title="Bu bağlantı çalışmıyor" body="Sahibi kapatmış olabilir. Yeni bir bağlantı iste." />
      </Screen>
    );
  }
  if (q.isPending) return <Screen back={homeName}><LoadingState /></Screen>;
  if (q.error) return <Screen back={homeName}><ErrorState error={q.error} onRetry={() => void q.refetch()} /></Screen>;
  const s = q.data;
  const count = s.kind === "trip" ? s.days.reduce((n, d) => n + d.places.length, 0) : s.places.length;
  const meta = [s.kind === "trip" ? s.destination : null, plural(count, "yer")].filter(Boolean).join(" · ");
  return (
    <Screen back={homeName} title={s.title} meta={meta}>
      <T size="label" tone="muted">Seninle paylaşıldı. Bakabilirsin, değiştirebilen sadece sahibi.</T>
      {s.kind === "collection" && s.description ? <T tone="muted">{s.description}</T> : null}
      {s.kind === "trip"
        ? s.days.map((d) => (
            <View key={d.number} style={{ gap: 8 }}>
              <T weight="semibold">{`${d.number}. gün`}{d.date ? ` · ${d.date}` : ""}</T>
              {d.places.length ? d.places.map((p, i) => <PlaceRow key={i} place={p} />) : <T size="label" tone="muted">Henüz bir şey planlanmadı.</T>}
            </View>
          ))
        : s.places.map((p, i) => <PlaceRow key={i} place={p} />)}
    </Screen>
  );
}

function PlaceRow({ place: p }: { place: SharedPlace }) {
  return (
    <Card style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
        <CategoryIcon category={p.category} />
        <View style={{ flex: 1 }}>
          <T weight="semibold">{p.name}</T>
          <T size="label" tone="muted">{[categoryLabel[p.category] ?? p.category, p.city].filter(Boolean).join(" · ")}</T>
        </View>
      </View>
      {p.note ? <T size="label">{p.note}</T> : null}
      <Button label="Google Haritalar" icon="external-link" variant="ghost" size="sm" onPress={() => { void Linking.openURL(mapsPlaceUrl(p)); }} />
    </Card>
  );
}
