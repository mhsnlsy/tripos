import { useState } from "react";
import { Image, Linking, Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { radius } from "@tripos/design-system";
import { PlaceMap } from "../../components/place-map";
import { CollectionPicker } from "../../components/collection-picker";
import { TripPicker } from "../../components/trip-picker";
import { NameSheet, RecommenderLine, tellFriend, useMarkVisited } from "../../components/friend";
import {
  Button, Card, CategoryIcon, ErrorNote, ErrorState, toast, IconButton, List, LoadingState, Row, Screen, SectionHead, Sheet, SignedIn, T, TextField, usePalette,
  fill, useGradients,
} from "../../components/ui";
import { api, type PlaceDetail, type PlaceSource } from "../../lib/api";
import { simpleHome } from "../../lib/features";
import { addToMap, useCurrentMap, useSharedMaps, type SharedMapSummary } from "../../lib/shared-maps";
import { setRecommender, usePeople } from "../../lib/people";
import { setVisited, useVisits } from "../../lib/visits";
import { collectionName, categoryLabel, hostOf, mapsPlaceUrl, platformName, timeAgo } from "../../lib/format";

/** Opens only web addresses: a source or website link comes from a shared post and could be anything. */
const openWeb = (url: string | null) => { if (url && /^https?:\/\//i.test(url)) void Linking.openURL(url); };

function SourceCard({ s }: { s: PlaceSource }) {
  const c = usePalette();
  const g = useGradients();
  const [broken, setBroken] = useState(false);
  const label = platformName[s.platform] ?? "Bağlantı";
  return (
    <Card onPress={s.url && /^https?:\/\//i.test(s.url) ? () => openWeb(s.url) : () => router.push(`/analysis/${s.analysisId}`)}
      accessibilityLabel={`${label} gönderisini aç`}>
      <View style={{ flexDirection: "row", gap: 12 }}>
        {s.image && !broken ? (
          <Image source={{ uri: s.image }} onError={() => setBroken(true)}
            style={{ width: 64, height: 84, borderRadius: radius.md, backgroundColor: c.surfaceMuted }} />
        ) : (
          <View style={{ width: 64, height: 84, borderRadius: radius.md, backgroundColor: c.surfaceMuted, alignItems: "center", justifyContent: "center", ...fill(g.accentSoft) }}>
            <Feather name="link-2" size={18} color={c.accent} />
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <T size="label" tone="muted">{label}{s.author ? ` · ${s.author}` : ""} · {timeAgo(s.sharedAt)}</T>
          {!!s.title && <T weight="medium" lines={2}>{s.title}</T>}
          {!!s.evidence && <T size="label" tone="muted" lines={3}>“{s.evidence}”</T>}
          {!s.title && !!s.url && <T size="label" tone="muted" lines={1}>{hostOf(s.url)}</T>}
        </View>
      </View>
    </Card>
  );
}

/** The cover picture of the post the place was found in; hidden when the picture no longer loads. */
function Cover({ uri, label }: { uri: string; label: string }) {
  const c = usePalette();
  const [broken, setBroken] = useState(false);
  if (broken) return null;
  return (
    <View style={{ height: 220, borderRadius: radius.lg, overflow: "hidden", backgroundColor: c.surfaceMuted }}>
      <Image source={{ uri }} onError={() => setBroken(true)} resizeMode="cover" style={{ width: "100%", height: "100%" }} accessibilityLabel={`${label} gönderisinden görsel`} />
      <View style={{ position: "absolute", left: 10, bottom: 10, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 9, paddingVertical: 4, borderRadius: radius.full, backgroundColor: "rgba(0,0,0,0.55)" }}>
        <Feather name="play-circle" size={12} color="#FFFFFF" />
        <T size="caption" weight="medium" style={{ color: "#FFFFFF" }}>{label} gönderisinden</T>
      </View>
    </View>
  );
}

/** A square-ish button with an icon over its label, for the main things to do with a place. */
function ActionTile({ icon, label, onPress, on }: { icon: "navigation" | "globe" | "edit-3" | "bookmark" | "map" | "check" | "check-circle" | "users"; label: string; onPress: () => void; on?: boolean }) {
  const c = usePalette();
  const g = useGradients();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => ({ flex: 1, alignItems: "center", gap: 6, paddingVertical: 12, borderRadius: radius.lg, borderWidth: 1, borderColor: on ? c.accent : c.border,
        backgroundColor: pressed ? c.surfaceMuted : c.surface, ...fill(pressed ? g.surfacePressed : g.surface), transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      <Feather name={icon} size={18} color={c.accent} />
      <T size="label" weight="medium">{label}</T>
    </Pressable>
  );
}

function PlaceView({ id }: { id: string }) {
  const pal = usePalette();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["place", id], queryFn: () => api<PlaceDetail>(`/places/${id}`) });
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [sheet, setSheet] = useState<"collection" | "trip" | "remove" | "friend" | null>(null);
  const visited = !!useVisits()[id];
  const from = usePeople().places[id] ?? "";
  const mark = useMarkVisited();
  const refresh = () => { for (const k of ["place", "places", "collections", "collection", "home"]) void qc.invalidateQueries({ queryKey: [k] }); };
  const addTo = useMutation({
    mutationFn: (collectionId: string) => api(`/collections/${collectionId}/places`, "POST", { placeId: id }),
    onSuccess: (_r, collectionId) => {
      const name = qc.getQueryData<{ items: { id: string; title: string }[] }>(["collections"])?.items.find((x) => x.id === collectionId)?.title;
      setSheet(null); refresh(); toast(name ? `${collectionName(name)} koleksiyonuna eklendi` : "Koleksiyona eklendi");
    },
  });
  const map = useCurrentMap(useSharedMaps(simpleHome).data?.items);
  const share = useMutation({
    mutationFn: (m: SharedMapSummary) => addToMap(m.id, [id]),
    onSuccess: (n, m) => { for (const k of ["maps", "map"]) void qc.invalidateQueries({ queryKey: [k] }); toast(n ? `“${m.title}” haritasına eklendi` : `Zaten “${m.title}” haritasında`); },
    onError: (e) => toast(e instanceof Error ? e.message : "Eklenemedi, yeniden dene"),
  });
  const forget = useMutation({
    // A place is in your library while it is in one of your collections, so taking it out of all of them removes it.
    mutationFn: async (collectionIds: string[]) => { for (const cid of collectionIds) await api(`/collections/${cid}/places/${id}`, "DELETE"); },
    onSuccess: () => { setSheet(null); refresh(); toast("Yerlerinden çıkarıldı"); if (router.canGoBack()) router.back(); else router.replace("/places"); },
  });
  const save = useMutation({
    mutationFn: (note: string) => api(`/places/${id}`, "PATCH", { note }),
    onSuccess: (_r, note) => {
      toast(note.trim() ? "Not kaydedildi" : "Not silindi"); setEditing(false); void qc.invalidateQueries({ queryKey: ["place", id] }); },
  });
  if (q.isPending) return <Screen back><LoadingState /></Screen>;
  if (q.error) return <Screen back><ErrorState error={q.error} onRetry={() => void q.refetch()} /></Screen>;
  const p = q.data;
  const where = [p.city, p.country].filter(Boolean).join(", ");
  const edit = () => { save.reset(); setText(p.note ?? ""); setEditing(true); };
  const cover = p.sources.find((s) => s.image)?.image ?? null;
  return (
    <Screen back title={p.name} meta={[categoryLabel[p.category] ?? "Yer", where].filter(Boolean).join(" · ")}
      onRefresh={() => void q.refetch()} refreshing={q.isRefetching}>
      {cover && <Cover uri={cover} label={platformName[p.sources[0]!.platform] ?? "Gönderi"} />}
      {!!p.address && (
        <View style={{ flexDirection: "row", gap: 6 }}>
          <Feather name="map-pin" size={14} color={pal.textMuted} style={{ marginTop: 3 }} />
          <T tone="muted" selectable style={{ flex: 1 }}>{p.address}</T>
        </View>
      )}
      {!simpleHome && <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1 }}><RecommenderLine name={from} ask="Kim önerdi?" onPress={() => setSheet("friend")} /></View>
        {visited && !!from && <Button label="Haber ver" icon="send" size="sm" variant="secondary" onPress={() => tellFriend(p.name, from)} />}
      </View>}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <ActionTile icon="navigation" label="Yol tarifi" onPress={() => { void Linking.openURL(mapsPlaceUrl(p)); }} />
        {!!p.website && <ActionTile icon="globe" label="Web sitesi" onPress={() => openWeb(p.website)} />}
        <ActionTile icon="edit-3" label={p.note ? "Notu düzenle" : "Not ekle"} onPress={edit} />
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <ActionTile icon={visited ? "check-circle" : "check"} label={visited ? "Gidildi" : "Gittim"} on={visited}
          onPress={() => { if (visited) { setVisited(id, false); toast("Gittim işareti kaldırıldı"); } else if (simpleHome) setVisited(id, true); else mark(p); }} />
        <ActionTile icon="bookmark" label="Koleksiyon" onPress={() => { addTo.reset(); setSheet("collection"); }} />
        {!simpleHome && <ActionTile icon="map" label="Geziye ekle" onPress={() => setSheet("trip")} />}
        {simpleHome && map && <ActionTile icon="users" label="Ortak haritaya" onPress={() => share.mutate(map)} />}
      </View>
      {!!p.note && (
        <>
          <SectionHead title="Notun" action="Düzenle" onAction={edit} />
          <Card onPress={edit} accessibilityLabel="Notu düzenle"><T selectable>{p.note}</T></Card>
        </>
      )}
      {p.latitude !== null && <PlaceMap places={[p]} height={cover ? 160 : 220} focus={p.id} />}

      {!!p.sources.length && (
        <>
          <SectionHead title={p.sources.length === 1 ? "Bulunduğu gönderi" : `Bulunduğu ${p.sources.length} gönderi`} />
          {p.sources.map((s) => <SourceCard key={s.id} s={s} />)}
        </>
      )}

      {!!p.collections.length && (
        <>
          <SectionHead title="Koleksiyonlar" />
          <List>
            {p.collections.map((col, i) => (
              <Row key={col.id} last={i === p.collections.length - 1} title={collectionName(col.title)} detail={col.note}
                leading={<CategoryIcon category={p.category} />} onPress={() => router.push(`/collection/${col.id}`)} />
            ))}
          </List>
        </>
      )}
      {!simpleHome && !!p.trips.length && (
        <>
          <SectionHead title="Geziler" />
          <List>
            {p.trips.map((t, i) => (
              <Row key={t.id} last={i === p.trips.length - 1} title={t.title}
                detail={t.days.length ? `Day ${t.days.join(", ")}` : null} onPress={() => router.push(`/trip/${t.id}`)} />
            ))}
          </List>
        </>
      )}

      {!!p.collections.length && (
        <Button label="Yerlerimden çıkar" icon="trash-2" variant="ghost" onPress={() => { forget.reset(); setSheet("remove"); }} />
      )}

      {sheet === "friend" && <NameSheet title="Kim önerdi?" initial={from} onSave={(n) => setRecommender(id, n)} onClose={() => setSheet(null)} />}
      {sheet === "collection" && (
        <CollectionPicker title={`${p.name} nereye eklensin?`} onClose={() => setSheet(null)} busy={addTo.isPending} error={addTo.error}
          onPick={(cid) => { if (cid) addTo.mutate(cid); }} />
      )}
      {sheet === "trip" && <TripPicker placeIds={[p.id]} suggestion={p.city} onClose={() => setSheet(null)} />}
      {sheet === "remove" && (
        <Sheet title={`${p.name} çıkarılsın mı?`} onClose={() => setSheet(null)}>
          <T tone="muted">
            {p.collections.length === 1 ? `${collectionName(p.collections[0]!.title)} koleksiyonundan çıkar` : `${p.collections.length} koleksiyondan da çıkar`}
            {p.trips.length ? ", planlandığı gezilerde ise kalır." : "."} Onu bulduğun gönderiden yeniden kaydedebilirsin.
          </T>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button label="Çıkar" variant="danger" disabled={forget.isPending} busy={forget.isPending} onPress={() => forget.mutate(p.collections.map((x) => x.id))} />
            <Button label="Vazgeç" variant="ghost" onPress={() => setSheet(null)} />
          </View>
          <ErrorNote error={forget.error} />
        </Sheet>
      )}
      {editing && (
        <Sheet title={p.name} onClose={() => setEditing(false)}>
          <TextField multiline value={text} onChangeText={setText} maxLength={2000}
            placeholder="Ne sipariş edilir, kim önerdi, en iyi ne zaman gidilir…" accessibilityLabel="Not" autoFocus />
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <View style={{ flex: 1 }}><Button label="Notu kaydet" size="lg" block disabled={save.isPending} onPress={() => save.mutate(text)} /></View>
            {!!p.note && <IconButton icon="trash-2" label="Notu sil" disabled={save.isPending} onPress={() => save.mutate("")} />}
          </View>
          <ErrorNote error={save.error} />
        </Sheet>
      )}
    </Screen>
  );
}

export default function Page() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SignedIn title="Yer">{id ? <PlaceView id={id} /> : null}</SignedIn>;
}
