import { useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PlaceMap } from "../../components/place-map";
import { PlaceSearch } from "../../components/place-search";
import { TripPicker } from "../../components/trip-picker";
import { ShareButton, ShareSheet } from "../../components/share-sheet";
import {
  Button, Card, CategoryIcon, EmptyState, ErrorNote, ErrorState, toast, Field, IconButton, LoadingState, Screen, Segmented, Sheet, SignedIn, T, TextField, usePalette,
  fill, useGradients,
} from "../../components/ui";
import { api, type CollectionDetail, type Place, type PlaceMatch } from "../../lib/api";
import { collectionName, categoryLabel, mapsPlaceUrl, plural } from "../../lib/format";

type SheetState = "add" | "edit" | "delete" | "share" | "trip" | { note: Place } | { remove: Place } | null;

function CollectionView({ id }: { id: string }) {
  const pal = usePalette();
  const grad = useGradients();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["collection", id], queryFn: () => api<CollectionDetail>(`/collections/${id}`) });
  const [sheet, setSheet] = useState<SheetState>(null);
  const [view, setView] = useState<"list" | "map">("list");
  const [focus, setFocus] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const close = () => setSheet(null);
  const act = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => {
      setSheet(null);
      for (const k of ["collection", "collections", "places", "home", "trip"]) void qc.invalidateQueries({ queryKey: [k] });
    },
  });
  if (q.isPending) return <Screen back="Koleksiyonlar"><LoadingState /></Screen>;
  if (q.error) return <Screen back="Koleksiyonlar"><ErrorState error={q.error} onRetry={() => void q.refetch()} /></Screen>;
  const c = q.data;
  const open = (s: SheetState) => { act.reset(); setSheet(s); };
  const cities = [...new Set(c.places.map((p) => p.city).filter(Boolean))];
  return (
    <Screen back="Koleksiyonlar" title={collectionName(c.title)} onRefresh={() => void q.refetch()} refreshing={q.isRefetching}
      meta={`${plural(c.places.length, "yer")}${cities.length ? ` · ${cities.slice(0, 3).join(", ")}${cities.length > 3 ? ` +${cities.length - 3}` : ""}` : ""}`}
      actions={
        <>
          <ShareButton kind="collection" id={c.id} onPress={() => open("share")} />
          <IconButton bordered icon="edit-2" label="Koleksiyonu düzenle" onPress={() => { setTitle(c.title); setText(c.description ?? ""); open("edit"); }} />
          <IconButton bordered icon="trash-2" label="Koleksiyonu sil" onPress={() => open("delete")} />
        </>
      }>
      {!!c.description && <T tone="muted">{c.description}</T>}
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        {!!c.places.length && <View style={{ flex: 1 }}><Segmented value={view} onChange={setView} options={[["list", "Liste"], ["map", "Harita"]]} /></View>}
        <Button label="Yer ekle" icon="plus" size="sm" onPress={() => open("add")} />
      </View>
      {c.places.length > 1 && (
        <Button label={`Bu ${c.places.length} yerle gezi planla`} icon="map" variant="secondary" block onPress={() => open("trip")} />
      )}
      {!c.places.length ? (
        <EmptyState icon="bookmark" title="Burada henüz yer yok" body="Adıyla bir yer ara ya da TripOS’a paylaştığın bir gönderiden yer kaydet." />
      ) : view === "map" ? (
        <PlaceMap places={c.places} height={480} focus={focus} onSelect={(pid) => { setFocus(pid); setView("list"); }} />
      ) : (
        c.places.map((p) => (
          <Card key={p.id} focused={focus === p.id}>
            <Pressable accessible={false} onPress={() => router.push(`/place/${p.id}`)}
              style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, opacity: pressed ? 0.7 : 1 })}>
              <CategoryIcon category={p.category} large />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T weight="semibold" lines={1}>{p.name}</T>
                <T size="label" tone="muted" lines={1}>{categoryLabel[p.category] ?? "Yer"}{p.city ? ` · ${p.city}` : ""}</T>
              </View>
              <Feather name="chevron-right" size={18} color={pal.textMuted} />
            </Pressable>
            {!!p.address && (
              <View style={{ flexDirection: "row", gap: 6 }}>
                <Feather name="map-pin" size={13} color={pal.textMuted} style={{ marginTop: 3 }} />
                <T size="label" tone="muted" style={{ flex: 1 }}>{p.address}</T>
              </View>
            )}
            {!!p.note && <View style={{ backgroundColor: pal.surfaceMuted, borderRadius: 8, padding: 10, ...fill(grad.accentSoft) }}><T size="label">{p.note}</T></View>}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 }}>
              <Button label="Google Haritalar" icon="external-link" variant="ghost" size="sm" onPress={() => { void Linking.openURL(mapsPlaceUrl(p)); }} />
              <View style={{ flex: 1 }} />
              <IconButton icon="file-text" label={p.note ? "Notu düzenle" : "Not ekle"} onPress={() => { setText(p.note ?? ""); open({ note: p }); }} />
              <IconButton icon="x" label="Koleksiyondan çıkar" onPress={() => open({ remove: p })} />
            </View>
          </Card>
        ))
      )}
      {sheet === "add" && (
        <Sheet title="Yer ekle" onClose={close}>
          <PlaceSearch busy={act.isPending} onPick={(m: PlaceMatch) => act.mutate(async () => { await api("/places", "POST", { place: m, collectionId: id }); toast(`${m.name} eklendi`); })} />
          <ErrorNote error={act.error} />
        </Sheet>
      )}
      {sheet === "edit" && (
        <Sheet title="Koleksiyonu düzenle" onClose={close}>
          <Field label="Ad"><TextField value={title} onChangeText={setTitle} maxLength={80} autoFocus /></Field>
          <Field label="Açıklama"><TextField value={text} onChangeText={setText} maxLength={1000} placeholder="İsteğe bağlı" /></Field>
          <Button label="Kaydet" size="lg" block disabled={!title.trim() || act.isPending} onPress={() => act.mutate(async () => { await api(`/collections/${id}`, "PUT", { title: title.trim(), description: text }); toast("Koleksiyon kaydedildi"); })} />
          <ErrorNote error={act.error} />
        </Sheet>
      )}
      {sheet === "trip" && <TripPicker placeIds={c.places.map((p) => p.id)} suggestion={cities[0] ?? c.title} onClose={close} />}
      {sheet === "share" && <ShareSheet kind="collection" id={c.id} title={collectionName(c.title)} onClose={close} />}
      {sheet === "delete" && (
        <Sheet title={`“${collectionName(c.title)}” silinsin mi?`} onClose={close}>
          <T tone="muted">Koleksiyon ve içindeki notlar silinir. Bu geri alınamaz.</T>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button label="Koleksiyonu sil" variant="danger" disabled={act.isPending} onPress={() => act.mutate(async () => { await api(`/collections/${id}`, "DELETE"); toast("Koleksiyon silindi"); router.replace("/collections"); })} />
            <Button label="Vazgeç" variant="ghost" onPress={close} />
          </View>
          <ErrorNote error={act.error} />
        </Sheet>
      )}
      {sheet && typeof sheet === "object" && "note" in sheet && (
        <Sheet title={sheet.note.name} onClose={close}>
          <TextField multiline value={text} onChangeText={setText} maxLength={1000} placeholder="Ne sipariş edilir, kim önerdi, en iyi ne zaman gidilir…" accessibilityLabel="Not" autoFocus />
          <Button label="Notu kaydet" size="lg" block disabled={act.isPending} onPress={() => { const p = sheet.note; act.mutate(async () => { await api(`/collections/${id}/places/${p.id}`, "PATCH", { note: text }); toast(text.trim() ? "Not kaydedildi" : "Not silindi"); }); }} />
          <ErrorNote error={act.error} />
        </Sheet>
      )}
      {sheet && typeof sheet === "object" && "remove" in sheet && (
        <Sheet title={`${sheet.remove.name} çıkarılsın mı?`} onClose={close}>
          <T tone="muted">Bu koleksiyondan, buradaki notuyla birlikte çıkar.</T>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button label="Çıkar" variant="danger" disabled={act.isPending} onPress={() => { const p = sheet.remove; act.mutate(async () => { await api(`/collections/${id}/places/${p.id}`, "DELETE"); toast(`${p.name} çıkarıldı`); }); }} />
            <Button label="Vazgeç" variant="ghost" onPress={close} />
          </View>
          <ErrorNote error={act.error} />
        </Sheet>
      )}
    </Screen>
  );
}

export default function Page() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SignedIn title="Koleksiyon">{id ? <CollectionView id={id} /> : null}</SignedIn>;
}
