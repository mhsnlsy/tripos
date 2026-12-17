import { useState } from "react";
import { Linking, Pressable, ScrollView, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { radius } from "@tripos/design-system";
import { PlaceMap } from "../../components/place-map";
import { PlaceSearch } from "../../components/place-search";
import { ShareButton, ShareSheet } from "../../components/share-sheet";
import { TripForm, type TripInput } from "../../components/trip-form";
import {
  Button, Card, CategoryIcon, EmptyState, ErrorNote, IconButton, LoadingState, Option, Screen, Segmented, Sheet, SignedIn, T, TextField, usePalette,
} from "../../components/ui";
import { api, type Place, type PlaceMatch, type TripDetail } from "../../lib/api";
import { categoryLabel, dateParts, dateRange, mapsRouteUrl, plural, tripTiming } from "../../lib/format";

type Item = TripDetail["days"][number]["places"][number];
type SheetState = "add" | "search" | "edit" | "delete" | "share" | { note: Item } | null;

function TripView({ id }: { id: string }) {
  const pal = usePalette();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["trip", id], queryFn: () => api<TripDetail>(`/trips/${id}`) });
  const saved = useQuery({ queryKey: ["places"], queryFn: () => api<{ items: Place[] }>("/places") });
  const [dayIndex, setDayIndex] = useState(0);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [note, setNote] = useState("");
  const [filter, setFilter] = useState("");
  const [view, setView] = useState<"plan" | "map">("plan");
  const [focus, setFocus] = useState<string | null>(null);
  const close = () => setSheet(null);
  const act = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => {
      setSheet(null);
      for (const k of ["trip", "trips", "places", "collections", "collection", "home"]) void qc.invalidateQueries({ queryKey: [k] });
    },
  });
  if (q.isPending) return <Screen back="Trips"><LoadingState /></Screen>;
  if (q.error) return <Screen back="Trips"><ErrorNote error={q.error} /></Screen>;
  const t = q.data;
  const day = t.days[Math.min(dayIndex, t.days.length - 1)];
  const open = (s: SheetState) => { act.reset(); setFilter(""); setSheet(s); };
  const item = (i: Item, action: string, value?: string) => act.mutate(() => api(`/trip-items/${i.itemId}`, "PATCH", { action, note: value ?? null }));
  const addSaved = (placeId: string) => act.mutate(() => api(`/trip-days/${day!.id}/places`, "POST", { placeId }));
  const addFound = (m: PlaceMatch) => act.mutate(async () => {
    const r = await api<{ placeId: string }>("/places", "POST", { place: m });
    await api(`/trip-days/${day!.id}/places`, "POST", { placeId: r.placeId });
  });
  const timing = tripTiming(t.startsOn, t.endsOn);
  const stops = day?.places ?? [];
  const route = mapsRouteUrl(stops);
  const needle = filter.trim().toLocaleLowerCase();
  const options = (saved.data?.items ?? []).filter((p) => !stops.some((x) => x.id === p.id)
    && (!needle || [p.name, p.city, p.address].some((v) => v?.toLocaleLowerCase().includes(needle))));
  const pins = stops.map((p) => ({ ...p, id: p.itemId }));
  return (
    <Screen back="Trips" title={t.title} onRefresh={() => void q.refetch()} refreshing={q.isRefetching}
      meta={[t.destination, dateRange(t.startsOn, t.endsOn), timing.state !== "undated" && timing.label].filter(Boolean).join(" · ")}
      actions={
        <>
          <ShareButton kind="trip" id={t.id} onPress={() => open("share")} />
          <IconButton bordered icon="edit-2" label="Edit trip" onPress={() => open("edit")} />
          <IconButton bordered icon="trash-2" label="Delete trip" onPress={() => open("delete")} />
        </>
      }>
      {!!t.notes && <T tone="muted">{t.notes}</T>}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} accessibilityRole="tablist">
        {t.days.map((d, i) => {
          const parts = d.date ? dateParts(d.date) : null;
          const on = d.id === day?.id;
          return (
            <Pressable key={d.id} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => { setDayIndex(i); setFocus(null); }}
              style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: radius.md, borderWidth: 1, borderColor: on ? pal.ink : pal.border, backgroundColor: on ? pal.ink : pal.surface }}>
              <T size="label" weight="semibold" style={{ color: on ? pal.onInk : pal.text }}>Day {d.number}</T>
              <T size="caption" style={{ color: on ? pal.onInk : pal.textMuted }}>{parts ? `${parts.weekday} ${parts.day} ${parts.month.toLowerCase()}` : plural(d.places.length, "stop")}</T>
            </Pressable>
          );
        })}
        <Pressable accessibilityRole="button" accessibilityLabel="Add a day" disabled={act.isPending} onPress={() => act.mutate(() => api(`/trips/${id}/days`, "POST"))}
          style={{ width: 48, borderRadius: radius.md, borderWidth: 1, borderStyle: "dashed", borderColor: pal.borderStrong, alignItems: "center", justifyContent: "center" }}>
          <Feather name="plus" size={16} color={pal.textMuted} />
        </Pressable>
      </ScrollView>
      {day && (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <T size="title" weight="semibold" style={{ flex: 1 }}>Day {day.number} <T size="label" tone="muted">{plural(stops.length, "stop")}</T></T>
            {route && <Button label="Directions" icon="navigation" size="sm" variant="secondary" onPress={() => { void Linking.openURL(route); }} />}
            <Button label="Add stop" icon="plus" size="sm" onPress={() => open("add")} />
          </View>
          {!sheet && <ErrorNote error={act.error} />}
          {stops.length > 0 && <Segmented value={view} onChange={setView} options={[["plan", "Plan"], ["map", "Map"]]} />}
          {!stops.length ? (
            <EmptyState icon="calendar" title={`Nothing planned for day ${day.number}`} body="Pick from places you’ve saved, or search for a new one. Stops show up in order on the map." />
          ) : view === "map" ? (
            <PlaceMap places={pins} numbered height={460} focus={focus} onSelect={(iid) => { setFocus(iid); setView("plan"); }} />
          ) : (
            stops.map((p, i) => (
              <View key={p.itemId} style={{ flexDirection: "row", gap: 10 }}>
                <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: pal.accent, alignItems: "center", justifyContent: "center", marginTop: 12 }}>
                  <T size="label" weight="semibold" style={{ color: pal.onAccent }}>{i + 1}</T>
                </View>
                <Card focused={focus === p.itemId} style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <CategoryIcon category={p.category} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T weight="semibold" onPress={p.latitude !== null ? () => { setFocus(p.itemId); setView("map"); } : undefined}>{p.name}</T>
                      <T size="label" tone="muted" lines={2}>{categoryLabel[p.category] ?? "Place"}{p.address ? ` · ${p.address}` : ""}</T>
                    </View>
                  </View>
                  {!!p.note && <View style={{ backgroundColor: pal.surfaceMuted, borderRadius: 8, padding: 10 }}><T size="label">{p.note}</T></View>}
                  <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
                    <IconButton icon="arrow-up" label={`Move ${p.name} up`} disabled={i === 0 || act.isPending} onPress={() => item(p, "up")} />
                    <IconButton icon="arrow-down" label={`Move ${p.name} down`} disabled={i === stops.length - 1 || act.isPending} onPress={() => item(p, "down")} />
                    <IconButton icon="file-text" label={`Note for ${p.name}`} onPress={() => { setNote(p.note ?? ""); open({ note: p }); }} />
                    <IconButton icon="x" label={`Remove ${p.name} from this day`} disabled={act.isPending} onPress={() => item(p, "remove")} />
                  </View>
                </Card>
              </View>
            ))
          )}
        </>
      )}
      {sheet === "add" && (
        <Sheet title={`Add to day ${day?.number}`} onClose={close}>
          {!!saved.data?.items.length && <TextField value={filter} onChangeText={setFilter} placeholder="Filter saved places" accessibilityLabel="Filter saved places" />}
          {saved.isPending ? <LoadingState /> : options.map((p) => (
            <Option key={p.id} title={p.name} detail={[p.city, p.address].filter(Boolean).join(" · ")} leading={<CategoryIcon category={p.category} />} disabled={act.isPending} onPress={() => addSaved(p.id)} />
          ))}
          {saved.data?.items.length === 0 && <T tone="muted">You haven’t saved any places yet.</T>}
          {!!saved.data?.items.length && !options.length && <T tone="muted">No saved place matches.</T>}
          <Button label="Search for a new place" icon="search" variant="secondary" onPress={() => setSheet("search")} />
          <ErrorNote error={act.error ?? saved.error} />
        </Sheet>
      )}
      {sheet === "search" && <Sheet title="Find a place" onClose={close}><PlaceSearch busy={act.isPending} onPick={addFound} /><ErrorNote error={act.error} /></Sheet>}
      {sheet === "edit" && (
        <Sheet title="Edit trip" onClose={close}>
          <TripForm action="Save trip" busy={act.isPending} error={act.error}
            initial={{ title: t.title, destination: t.destination, startsOn: t.startsOn, endsOn: t.endsOn, notes: t.notes }}
            onSubmit={(v: TripInput) => act.mutate(() => api(`/trips/${id}`, "PUT", v))} />
        </Sheet>
      )}
      {sheet === "share" && <ShareSheet kind="trip" id={t.id} title={t.title} onClose={close} />}
      {sheet === "delete" && (
        <Sheet title={`Delete “${t.title}”?`} onClose={close}>
          <T tone="muted">The trip and its day plans will be deleted. Your saved places stay. This can’t be undone.</T>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button label="Delete trip" variant="danger" disabled={act.isPending} onPress={() => act.mutate(async () => { await api(`/trips/${id}`, "DELETE"); router.replace("/trips"); })} />
            <Button label="Keep it" variant="ghost" onPress={close} />
          </View>
          <ErrorNote error={act.error} />
        </Sheet>
      )}
      {sheet && typeof sheet === "object" && (
        <Sheet title={sheet.note.name} onClose={close}>
          <TextField multiline value={note} onChangeText={setNote} maxLength={1000} placeholder="Booked for 20:00, ask for the terrace…" accessibilityLabel="Note" autoFocus />
          <Button label="Save note" size="lg" block disabled={act.isPending} onPress={() => item(sheet.note, "note", note)} />
          <ErrorNote error={act.error} />
        </Sheet>
      )}
    </Screen>
  );
}

export default function Page() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SignedIn title="Trip">{id ? <TripView id={id} /> : null}</SignedIn>;
}
