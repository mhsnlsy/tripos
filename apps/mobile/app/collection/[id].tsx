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
import { categoryLabel, mapsPlaceUrl, plural } from "../../lib/format";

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
  if (q.isPending) return <Screen back="Collections"><LoadingState /></Screen>;
  if (q.error) return <Screen back="Collections"><ErrorState error={q.error} onRetry={() => void q.refetch()} /></Screen>;
  const c = q.data;
  const open = (s: SheetState) => { act.reset(); setSheet(s); };
  const cities = [...new Set(c.places.map((p) => p.city).filter(Boolean))];
  return (
    <Screen back="Collections" title={c.title} onRefresh={() => void q.refetch()} refreshing={q.isRefetching}
      meta={`${plural(c.places.length, "place")}${cities.length ? ` · ${cities.slice(0, 3).join(", ")}${cities.length > 3 ? ` +${cities.length - 3}` : ""}` : ""}`}
      actions={
        <>
          <ShareButton kind="collection" id={c.id} onPress={() => open("share")} />
          <IconButton bordered icon="edit-2" label="Edit collection" onPress={() => { setTitle(c.title); setText(c.description ?? ""); open("edit"); }} />
          <IconButton bordered icon="trash-2" label="Delete collection" onPress={() => open("delete")} />
        </>
      }>
      {!!c.description && <T tone="muted">{c.description}</T>}
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        {!!c.places.length && <View style={{ flex: 1 }}><Segmented value={view} onChange={setView} options={[["list", "List"], ["map", "Map"]]} /></View>}
        <Button label="Add place" icon="plus" size="sm" onPress={() => open("add")} />
      </View>
      {c.places.length > 1 && (
        <Button label={`Plan a trip with these ${c.places.length} places`} icon="map" variant="secondary" block onPress={() => open("trip")} />
      )}
      {!c.places.length ? (
        <EmptyState icon="bookmark" title="Nothing saved here yet" body="Search for a place by name, or save places from a post you share with TripOS." />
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
                <T size="label" tone="muted" lines={1}>{categoryLabel[p.category] ?? "Place"}{p.city ? ` · ${p.city}` : ""}</T>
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
              <Button label="Google Maps" icon="external-link" variant="ghost" size="sm" onPress={() => { void Linking.openURL(mapsPlaceUrl(p)); }} />
              <View style={{ flex: 1 }} />
              <IconButton icon="file-text" label={p.note ? "Edit note" : "Add note"} onPress={() => { setText(p.note ?? ""); open({ note: p }); }} />
              <IconButton icon="x" label="Remove from collection" onPress={() => open({ remove: p })} />
            </View>
          </Card>
        ))
      )}
      {sheet === "add" && (
        <Sheet title="Add a place" onClose={close}>
          <PlaceSearch busy={act.isPending} onPick={(m: PlaceMatch) => act.mutate(async () => { await api("/places", "POST", { place: m, collectionId: id }); toast(`Added ${m.name}`); })} />
          <ErrorNote error={act.error} />
        </Sheet>
      )}
      {sheet === "edit" && (
        <Sheet title="Edit collection" onClose={close}>
          <Field label="Name"><TextField value={title} onChangeText={setTitle} maxLength={80} autoFocus /></Field>
          <Field label="Description"><TextField value={text} onChangeText={setText} maxLength={1000} placeholder="Optional" /></Field>
          <Button label="Save" size="lg" block disabled={!title.trim() || act.isPending} onPress={() => act.mutate(async () => { await api(`/collections/${id}`, "PUT", { title: title.trim(), description: text }); toast("Collection saved"); })} />
          <ErrorNote error={act.error} />
        </Sheet>
      )}
      {sheet === "trip" && <TripPicker placeIds={c.places.map((p) => p.id)} suggestion={cities[0] ?? c.title} onClose={close} />}
      {sheet === "share" && <ShareSheet kind="collection" id={c.id} title={c.title} onClose={close} />}
      {sheet === "delete" && (
        <Sheet title={`Delete “${c.title}”?`} onClose={close}>
          <T tone="muted">The collection and its notes will be deleted. This can’t be undone.</T>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button label="Delete collection" variant="danger" disabled={act.isPending} onPress={() => act.mutate(async () => { await api(`/collections/${id}`, "DELETE"); toast("Collection deleted"); router.replace("/collections"); })} />
            <Button label="Keep it" variant="ghost" onPress={close} />
          </View>
          <ErrorNote error={act.error} />
        </Sheet>
      )}
      {sheet && typeof sheet === "object" && "note" in sheet && (
        <Sheet title={sheet.note.name} onClose={close}>
          <TextField multiline value={text} onChangeText={setText} maxLength={1000} placeholder="What to order, who told you about it, best time to go…" accessibilityLabel="Note" autoFocus />
          <Button label="Save note" size="lg" block disabled={act.isPending} onPress={() => { const p = sheet.note; act.mutate(async () => { await api(`/collections/${id}/places/${p.id}`, "PATCH", { note: text }); toast(text.trim() ? "Note saved" : "Note deleted"); }); }} />
          <ErrorNote error={act.error} />
        </Sheet>
      )}
      {sheet && typeof sheet === "object" && "remove" in sheet && (
        <Sheet title={`Remove ${sheet.remove.name}?`} onClose={close}>
          <T tone="muted">It leaves this collection, together with its note here.</T>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button label="Remove" variant="danger" disabled={act.isPending} onPress={() => { const p = sheet.remove; act.mutate(async () => { await api(`/collections/${id}/places/${p.id}`, "DELETE"); toast(`Removed ${p.name}`); }); }} />
            <Button label="Keep it" variant="ghost" onPress={close} />
          </View>
          <ErrorNote error={act.error} />
        </Sheet>
      )}
    </Screen>
  );
}

export default function Page() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SignedIn title="Collection">{id ? <CollectionView id={id} /> : null}</SignedIn>;
}
