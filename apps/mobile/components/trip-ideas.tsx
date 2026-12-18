import { useState } from "react";
import { View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Button, CategoryIcon, Chip, ErrorNote, LoadingState, Option, T } from "./ui";
import { api, type TravelTips, type TripIdea, type TripIdeas } from "../lib/api";
import { plural } from "../lib/format";

/**
 * Places worth seeing at the trip's destination, each one found on the map. The user ticks the ones they want; for a
 * country the usual cities come first as filters.
 */
export function IdeasPicker({ tripId, destination, busy, onAdd, action = "Add", initialCity = null }: {
  tripId: string; destination: string; busy?: boolean; action?: string; initialCity?: string | null;
  onAdd: (ideas: TripIdea[], cityDays: number | null) => void;
}) {
  const [city, setCity] = useState<string | null>(initialCity);
  const [picked, setPicked] = useState<Map<string, TripIdea>>(new Map());
  const all = useQuery({ queryKey: ["trip-ideas", tripId, null], queryFn: () => api<TripIdeas>(`/trips/${tripId}/ideas`), staleTime: 3_600_000, retry: 0 });
  const one = useQuery({
    queryKey: ["trip-ideas", tripId, city], enabled: !!city, staleTime: 3_600_000, retry: 0,
    queryFn: () => api<TripIdeas>(`/trips/${tripId}/ideas?city=${encodeURIComponent(city!)}`),
  });
  const q = city ? one : all;
  const cities = all.data?.cities ?? [];
  const toggle = (i: TripIdea) => setPicked((m) => {
    const next = new Map(m);
    if (next.has(i.match.providerPlaceId)) next.delete(i.match.providerPlaceId); else next.set(i.match.providerPlaceId, i);
    return next;
  });
  const chosen = [...picked.values()];
  const chosenCities = new Set(chosen.map((i) => i.city?.toLocaleLowerCase()).filter(Boolean));
  const cityDays = cities.filter((c) => chosenCities.has(c.name.toLocaleLowerCase())).reduce((a, c) => a + c.days, 0) || null;
  return (
    <View style={{ gap: 10 }}>
      {cities.length > 1 && (
        <View style={{ gap: 6 }}>
          <T size="label" tone="muted">A first visit to {all.data?.destination?.name ?? destination} usually covers {cities.map((c) => `${c.name} (${plural(c.days, "day")})`).join(", ")}.</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            <Chip label="Everywhere" selected={!city} onPress={() => setCity(null)} />
            {cities.map((c) => <Chip key={c.name} label={c.name} selected={city === c.name} onPress={() => setCity(c.name)} />)}
          </View>
        </View>
      )}
      {q.isPending ? (
        <View style={{ gap: 4 }}>
          <LoadingState label="Finding places" />
          <T size="label" tone="muted" style={{ textAlign: "center" }}>Finding places in {city ?? destination} and checking each one on the map. This takes about half a minute.</T>
        </View>
      ) : q.error ? (
        <>
          <ErrorNote error={q.error} />
          <Button label="Try again" icon="refresh-cw" size="sm" variant="secondary" onPress={() => void q.refetch()} />
        </>
      ) : !q.data?.ideas.length ? (
        <T tone="muted">No places could be confirmed on the map for {city ?? destination}. Try a city name, or search for a place.</T>
      ) : (
        q.data.ideas.map((i) => (
          <Option key={i.match.providerPlaceId} title={i.name} selected={picked.has(i.match.providerPlaceId)} onPress={() => toggle(i)}
            detail={[i.city ?? i.match.city, i.why].filter(Boolean).join(" · ")} leading={<CategoryIcon category={i.category} />} />
        ))
      )}
      {!!q.data?.ideas.length && <T size="caption" tone="muted">Suggestions, each found on the map. Check opening times before you go.</T>}
      <Button label={chosen.length ? `${action} ${plural(chosen.length, "place")}` : "Tick the places you want"} icon="plus" size="lg" block
        disabled={!chosen.length || busy} busy={busy} onPress={() => onAdd(chosen, cityDays)} />
    </View>
  );
}

/** How to get between the trip's cities and around each one. Loaded only when asked, since it takes a few seconds. */
export function TravelTipsCard({ tripId, stamp }: { tripId: string; stamp: string }) {
  const [on, setOn] = useState(false);
  const q = useQuery({ queryKey: ["travel-tips", tripId, stamp], enabled: on, staleTime: 3_600_000, retry: 0, queryFn: () => api<TravelTips>(`/trips/${tripId}/travel-tips`) });
  if (!on) return <Button label="Getting there and around" icon="compass" variant="secondary" block onPress={() => setOn(true)} />;
  if (q.isPending) return <LoadingState label="Loading travel tips" />;
  if (q.error) return <ErrorNote error={q.error} />;
  const { legs, cities } = q.data;
  if (!legs.length && !cities.length) return <T tone="muted">Add places with a city to get travel tips.</T>;
  return (
    <View style={{ gap: 12 }}>
      {legs.map((l) => (
        <View key={`${l.from}-${l.to}`} style={{ gap: 4 }}>
          <T weight="semibold">{l.from} to {l.to}</T>
          {l.options.map((o, i) => (
            <T key={i} size="label" tone={i ? "muted" : undefined}>
              {cap(o.mode)}{o.duration ? `, ${o.duration}` : ""}{o.cost ? `, ${o.cost}` : ""}{o.note ? `. ${o.note}` : ""}
            </T>
          ))}
        </View>
      ))}
      {cities.map((c) => (
        <View key={c.city} style={{ gap: 4 }}>
          <T weight="semibold">Getting around {c.city}</T>
          {c.tips.map((tip, i) => <T key={i} size="label">• {tip}</T>)}
        </View>
      ))}
      <T size="caption" tone="muted">Rough suggestions. Check times and prices with the operator before you book.</T>
    </View>
  );
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
