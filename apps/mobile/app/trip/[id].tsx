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
import { IdeasPicker, TravelTipsCard } from "../../components/trip-ideas";
import {
  Button, Card, CategoryIcon, Chip, EmptyState, ErrorNote, Field, IconButton, LoadingState, Option, Screen, Segmented, Sheet, SignedIn, T, TextField, usePalette,
  fill, useGradients,
} from "../../components/ui";
import { api, type Place, type PlaceMatch, type TripDetail, type TripIdea } from "../../lib/api";
import { categoryLabel, dateParts, dateRange, daysBetween, mapsRouteUrl, plural, tripTiming } from "../../lib/format";
import { legHint, planDays, describeDays, type DayKind } from "../../lib/plan";
import { bestOrder, distanceLabel, minutesLabel, pathLength } from "../../lib/route";

const LENGTHS: [number | null, string][] = [[null, "No length"], [30, "30 min"], [60, "1 h"], [90, "1 h 30 min"], [120, "2 h"], [180, "3 h"]];
const isTime = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
/** Reads "930", "9:30" or "09.30" as 09:30. */
function normaliseTime(v: string): string {
  const m = /^(\d{1,2})[:.]?(\d{2})$/.exec(v.trim());
  return m ? `${m[1]!.padStart(2, "0")}:${m[2]}` : v.trim();
}

type Item = TripDetail["days"][number]["places"][number];
type SheetState = "add" | "search" | "ideas" | "days" | "edit" | "delete" | "share" | { note: Item } | { plan: Item } | null;

const MAX_DAYS = 30;
const short = (s: string) => (s.length > 18 ? `${s.slice(0, 17)}…` : s);
const dateDays = (t: { startsOn: string | null; endsOn: string | null }) => (t.startsOn && t.endsOn && t.endsOn >= t.startsOn ? daysBetween(t.startsOn, t.endsOn) + 1 : null);

/** Spreads every stop of the trip over `n` days (adding days when needed) and puts each day in a short walking order. */
async function arrangeDays(tripId: string, n: number) {
  let trip = await api<TripDetail>(`/trips/${tripId}`);
  if (trip.days.length < n) {
    for (let k = trip.days.length; k < n; k++) await api(`/trips/${tripId}/days`, "POST");
    trip = await api<TripDetail>(`/trips/${tripId}`);
  }
  const items = trip.days.flatMap((d) => d.places.map((p) => ({ ...p, dayId: d.id })));
  const seen = new Set<string>();
  const unique = items.filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
  const plan = planDays(unique, n);
  const rank = new Map<string, number>();
  for (const [i, list] of plan.entries()) {
    const dayId = trip.days[i]!.id;
    for (const [j, p] of list.entries()) {
      rank.set(p.itemId, j);
      if (p.dayId === dayId) continue;
      try {
        await api(`/trip-items/${p.itemId}/plan`, "PATCH", { startTime: p.startTime ? p.startTime.slice(0, 5) : null, minutes: p.minutes ?? null, dayId });
      } catch (err) {
        // The same place is already on that day: leave this copy where it is. Anything else stops the plan and shows why.
        if ((err as { status?: number }).status !== 409) throw err;
      }
    }
  }
  trip = await api<TripDetail>(`/trips/${tripId}`);
  for (const d of trip.days) {
    const ids = d.places.map((p) => p.itemId);
    const sorted = [...ids].sort((a, b) => (rank.get(a) ?? 1e6) - (rank.get(b) ?? 1e6));
    if (sorted.length > 1 && sorted.some((x, i) => x !== ids[i])) await api(`/trip-days/${d.id}/order`, "PUT", { itemIds: sorted });
  }
}

function TripView({ id }: { id: string }) {
  const pal = usePalette();
  const grad = useGradients();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["trip", id], queryFn: () => api<TripDetail>(`/trips/${id}`) });
  const saved = useQuery({ queryKey: ["places"], queryFn: () => api<{ items: Place[] }>("/places") });
  const [dayIndex, setDayIndex] = useState(0);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [note, setNote] = useState("");
  const [filter, setFilter] = useState("");
  const [view, setView] = useState<"plan" | "map">("plan");
  const [focus, setFocus] = useState<string | null>(null);
  const [start, setStart] = useState("");
  const [length, setLength] = useState<number | null>(null);
  const [moveTo, setMoveTo] = useState<string | null>(null);
  const [dayCount, setDayCount] = useState(1);
  const [ideasCity, setIdeasCity] = useState<string | null>(null);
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
  const allStops = t.days.flatMap((d) => d.places);
  const place = t.destination?.trim() || null;
  const addIdeas = (ideas: TripIdea[], cityDays: number | null) => act.mutate(async () => {
    const wasEmpty = allStops.length === 0;
    for (const i of ideas) {
      const r = await api<{ placeId: string }>("/places", "POST", { place: i.match });
      await api(`/trip-days/${day!.id}/places`, "POST", { placeId: r.placeId });
    }
    const n = Math.min(MAX_DAYS, dateDays(t) ?? (wasEmpty ? Math.max(t.days.length, cityDays ?? Math.ceil(ideas.length / 3)) : t.days.length));
    // Spread what was added over the whole trip, so it never piles up on the day that happened to be open.
    if (ideas.length && n > 1 && (!wasEmpty || ideas.length > 1)) await arrangeDays(id, n);
  });
  const tripDays = dateDays(t);
  const spreadDays = Math.min(MAX_DAYS, tripDays ?? t.days.length);
  const openDays = () => { setDayCount(Math.max(1, Math.min(MAX_DAYS, tripDays ?? Math.max(t.days.length, Math.ceil(allStops.length / 3))))); open("days"); };
  const kinds = describeDays(t.days.map((d) => d.places));
  const kindOf = (i: number) => kinds[i];
  const kindLabel = (k: DayKind | undefined) => !k ? null
    : k.kind === "travel" ? (k.from && k.to ? `${k.from} → ${k.to}` : "Travel day")
    : k.kind === "free" ? (k.base ? `Free in ${k.base}` : "Free day")
    : k.kind === "daytrip" ? (k.base ? `Trip to ${k.base}` : "Day trip") : k.base;
  const timing = tripTiming(t.startsOn, t.endsOn);
  const stops = day?.places ?? [];
  const dayKind = kindOf(Math.min(dayIndex, t.days.length - 1));
  const route = mapsRouteUrl(stops);
  const needle = filter.trim().toLocaleLowerCase();
  const country = qc.getQueryData<{ destination: { country: string | null } | null }>(["trip-ideas", id, null])?.destination?.country?.toLocaleLowerCase();
  const here = (p: Place) => (!!country && p.country?.toLocaleLowerCase() === country)
    || (!!place && [p.city, p.country].some((v) => !!v && place.toLocaleLowerCase().includes(v.toLocaleLowerCase())));
  const options = (saved.data?.items ?? []).filter((p) => !stops.some((x) => x.id === p.id)
    && (!needle || [p.name, p.city, p.address].some((v) => v?.toLocaleLowerCase().includes(needle))))
    .sort((a, b) => Number(here(b)) - Number(here(a)));
  const pins = stops.map((p) => ({ ...p, id: p.itemId }));
  const walk = pathLength(stops);
  const better = bestOrder(stops);
  const planStop = (p: Item) => { setStart(p.startTime ?? ""); setLength(p.minutes ?? null); setMoveTo(null); open({ plan: p }); };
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
      {allStops.length === 0 && place && (
        <Card>
          <T size="title" weight="semibold">Places to see in {place}</T>
          <T size="label" tone="muted">Tick the ones you want. I’ll spread them over the days and put each day in a short walking order.</T>
          <IdeasPicker tripId={id} destination={place} busy={act.isPending} onAdd={addIdeas} action="Plan" />
          <ErrorNote error={act.error} />
        </Card>
      )}
      {allStops.length === 0 && !place && (
        <EmptyState icon="map-pin" title="Where are you going?" body="Add a city or country to the trip and I’ll suggest places to see and plan the days.">
          <Button label="Add a destination" icon="edit-2" onPress={() => open("edit")} />
        </EmptyState>
      )}
      {allStops.length > 1 && (
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}><Button label="Plan my days" icon="calendar" variant="secondary" block disabled={act.isPending} onPress={openDays} /></View>
          {place && <View style={{ flex: 1 }}><Button label="More ideas" icon="star" variant="secondary" block onPress={() => { setIdeasCity(null); open("ideas"); }} /></View>}
        </View>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} accessibilityRole="tablist">
        {t.days.map((d, i) => {
          const parts = d.date ? dateParts(d.date) : null;
          const on = d.id === day?.id;
          return (
            <Pressable key={d.id} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => { setDayIndex(i); setFocus(null); }}
              style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: radius.md, borderWidth: 1, borderColor: on ? "transparent" : pal.border, backgroundColor: on ? pal.accent : pal.surface, ...fill(on ? grad.accent : grad.surface) }}>
              <T size="label" weight="semibold" style={{ color: on ? "#FFFFFF" : pal.text }}>Day {d.number}</T>
              <T size="caption" style={{ color: on ? "rgba(255,255,255,0.85)" : pal.textMuted }}>{parts ? `${parts.weekday} ${parts.day} ${parts.month.toLowerCase()}` : plural(d.places.length, "stop")}</T>
              {!!kindLabel(kindOf(i)) && <T size="caption" style={{ color: on ? "rgba(255,255,255,0.85)" : pal.textMuted }}>{short(kindLabel(kindOf(i))!)}</T>}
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
          <View style={{ gap: 8 }}>
            <T size="title" weight="semibold">Day {day.number} <T size="label" tone="muted">{plural(stops.length, "stop")}{walk > 0 ? ` · ${distanceLabel(walk)}` : ""}</T></T>
            {dayKind && dayKind.kind !== "travel" && dayKind.base && stops.length > 0 && (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Feather name={dayKind.kind === "daytrip" ? "sunrise" : "home"} size={13} color={pal.textMuted} />
                <T size="label" tone="muted">{dayKind.kind === "daytrip" ? `Day trip from ${dayKind.from ?? "your base"}` : `Staying in ${dayKind.base}`}</T>
              </View>
            )}
            <View style={{ flexDirection: "row", gap: 8 }}>
              {route && <View style={{ flex: 1 }}><Button label="Directions" icon="navigation" size="sm" variant="secondary" block onPress={() => { void Linking.openURL(route); }} /></View>}
              <View style={{ flex: 1 }}><Button label="Add stop" icon="plus" size="sm" block onPress={() => open("add")} /></View>
            </View>
          </View>
          {!sheet && <ErrorNote error={act.error} />}
          {better && view === "plan" && (
            <Card>
              <T size="label">A different order cuts the straight-line distance from {distanceLabel(walk)} to {distanceLabel(pathLength(better))}.</T>
              <Button label="Use best order" icon="shuffle" size="sm" variant="secondary" disabled={act.isPending}
                onPress={() => act.mutate(() => api(`/trip-days/${day.id}/order`, "PUT", { itemIds: better.map((x) => x.itemId) }))} />
            </Card>
          )}
          {stops.length > 0 && <Segmented value={view} onChange={setView} options={[["plan", "Plan"], ["map", "Map"]]} />}
          {!stops.length ? (
            allStops.length === 0 ? null : dayKind?.kind === "travel" ? (
              <EmptyState icon="truck" title={dayKind.from && dayKind.to ? `Travel day: ${dayKind.from} to ${dayKind.to}` : "Travel day"}
                body="This day is kept light for the journey. Getting there and around below has the ways to travel. Add a stop if you want to see something on the way." />
            ) : (
              <EmptyState icon="sun" title={dayKind?.base ? `Free day in ${dayKind.base}` : `Nothing planned for day ${day.number}`}
                body={dayKind?.base ? `Rest, wander, or add a few more places in ${dayKind.base}.` : "Add a stop, or use Plan my days to spread your places over every day."}>
                {place && <Button label={dayKind?.base ? `Ideas for ${dayKind.base}` : "Ideas"} icon="star" variant="secondary" onPress={() => { setIdeasCity(dayKind?.base ?? null); open("ideas"); }} />}
              </EmptyState>
            )
          ) : view === "map" ? (
            <PlaceMap places={pins} numbered height={460} focus={focus} onSelect={(iid) => { setFocus(iid); setView("plan"); }} />
          ) : (
            stops.map((p, i) => {
              const hint = i > 0 ? legHint(stops[i - 1]!, p) : null;
              return (
              <View key={p.itemId} style={{ gap: 6 }}>
              {hint && (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 6 }}>
                  <Feather name={hint.icon} size={13} color={pal.textMuted} />
                  <T size="caption" tone="muted" style={{ flex: 1 }}>{hint.text}</T>
                </View>
              )}
              <View style={{ flexDirection: "row", gap: 10 }}>
                <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: pal.accent, alignItems: "center", justifyContent: "center", marginTop: 12, ...fill(grad.accent) }}>
                  <T size="label" weight="semibold" style={{ color: pal.onAccent }}>{i + 1}</T>
                </View>
                <Card focused={focus === p.itemId} style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <CategoryIcon category={p.category} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      {!!(p.startTime || p.minutes) && (
                        <T size="label" weight="semibold" style={{ color: pal.accent }} onPress={() => planStop(p)}>
                          {[p.startTime, p.minutes ? minutesLabel(p.minutes) : null].filter(Boolean).join(" · ")}
                        </T>
                      )}
                      <T weight="semibold" onPress={() => router.push(`/place/${p.id}`)}>{p.name}</T>
                      <T size="label" tone="muted" lines={2}>{categoryLabel[p.category] ?? "Place"}{p.address ? ` · ${p.address}` : ""}</T>
                    </View>
                  </View>
                  {!!p.note && <View style={{ backgroundColor: pal.surfaceMuted, borderRadius: 8, padding: 10, ...fill(grad.accentSoft) }}><T size="label">{p.note}</T></View>}
                  <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
                    <IconButton icon="arrow-up" label={`Move ${p.name} up`} disabled={i === 0 || act.isPending} onPress={() => item(p, "up")} />
                    <IconButton icon="arrow-down" label={`Move ${p.name} down`} disabled={i === stops.length - 1 || act.isPending} onPress={() => item(p, "down")} />
                    <IconButton icon="clock" label={`Time for ${p.name}`} disabled={act.isPending} onPress={() => planStop(p)} />
                    <IconButton icon="file-text" label={`Note for ${p.name}`} onPress={() => { setNote(p.note ?? ""); open({ note: p }); }} />
                    <IconButton icon="x" label={`Remove ${p.name} from this day`} disabled={act.isPending} onPress={() => item(p, "remove")} />
                  </View>
                </Card>
              </View>
              </View>
              );
            })
          )}
        </>
      )}
      {allStops.some((p) => p.city) && (
        <Card>
          <T size="title" weight="semibold">Getting there and around</T>
          <TravelTipsCard tripId={id} stamp={[...new Set(allStops.map((p) => p.city).filter(Boolean))].join("|")} />
        </Card>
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
          {place && <Button label={`Ideas for ${place}`} icon="star" variant="secondary" onPress={() => { setIdeasCity(null); setSheet("ideas"); }} />}
          <ErrorNote error={act.error ?? saved.error} />
        </Sheet>
      )}
      {sheet === "ideas" && place && (
        <Sheet title={`Ideas for ${place}`} onClose={close}>
          <T size="label" tone="muted">{spreadDays > 1 ? `Ticked places are spread over your ${spreadDays} days by city and distance.` : `Ticked places go to day ${day?.number}.`}</T>
          <IdeasPicker tripId={id} destination={place} busy={act.isPending} onAdd={addIdeas} initialCity={ideasCity} />
          <ErrorNote error={act.error} />
        </Sheet>
      )}
      {sheet === "days" && (
        <Sheet title="Plan my days" onClose={close}>
          <T tone="muted">I’ll spread all {plural(allStops.length, "stop")} over the days. Places close to each other share a base where you sleep, each base gets days in a row, the first day in a new base is kept light for the journey, and each day follows a short path. Times you set stay.</T>
          {!!tripDays && <T size="label" tone="muted">Your trip is {plural(tripDays, "day")} long.</T>}
          <Field label="Days">
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {Array.from({ length: Math.min(MAX_DAYS, Math.max(14, tripDays ?? 0, t.days.length)) }, (_, k) => k + 1).map((k) => (
                <Chip key={k} label={String(k)} selected={dayCount === k} onPress={() => setDayCount(k)} />
              ))}
            </View>
          </Field>
          {t.days.length > dayCount && <T size="label" tone="muted">Days after day {dayCount} will be left empty.</T>}
          <Button label={`Plan ${plural(dayCount, "day")}`} size="lg" block busy={act.isPending} disabled={act.isPending} onPress={() => act.mutate(() => arrangeDays(id, dayCount))} />
          <ErrorNote error={act.error} />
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
      {sheet && typeof sheet === "object" && "plan" in sheet && (
        <Sheet title={sheet.plan.name} onClose={close}>
          <Field label="Start time">
            <TextField value={start} onChangeText={setStart} onBlur={() => setStart(normaliseTime(start))} placeholder="09:30"
              keyboardType="numbers-and-punctuation" maxLength={5} accessibilityLabel="Start time" />
          </Field>
          <Field label="How long">
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {LENGTHS.map(([n, label]) => <Chip key={label} label={label} selected={length === n} onPress={() => setLength(n)} />)}
            </View>
          </Field>
          {t.days.length > 1 && (
            <Field label="Day">
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {t.days.map((d) => <Chip key={d.id} label={`Day ${d.number}`} selected={(moveTo ?? day?.id) === d.id} onPress={() => setMoveTo(d.id)} />)}
              </View>
            </Field>
          )}
          {!!start.trim() && !isTime(normaliseTime(start)) && <T size="label" tone="muted">Use a 24-hour time like 09:30.</T>}
          <Button label="Save" size="lg" block disabled={act.isPending || (!!start.trim() && !isTime(normaliseTime(start)))}
            onPress={() => {
              const p = sheet.plan;
              const time = start.trim() ? normaliseTime(start) : null;
              act.mutate(() => api(`/trip-items/${p.itemId}/plan`, "PATCH", { startTime: time, minutes: length, dayId: moveTo && moveTo !== day?.id ? moveTo : null }));
            }} />
          <ErrorNote error={act.error} />
        </Sheet>
      )}
      {sheet && typeof sheet === "object" && "note" in sheet && (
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
