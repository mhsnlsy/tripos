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
export function IdeasPicker({ tripId, destination, busy, onAdd, action = "ekle", initialCity = null }: {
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
          <T size="label" tone="muted">{all.data?.destination?.name ?? destination} için ilk gezide genelde şuralar görülür: {cities.map((c) => `${c.name} (${plural(c.days, "gün")})`).join(", ")}.</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            <Chip label="Hepsi" selected={!city} onPress={() => setCity(null)} />
            {cities.map((c) => <Chip key={c.name} label={c.name} selected={city === c.name} onPress={() => setCity(c.name)} />)}
          </View>
        </View>
      )}
      {q.isPending ? (
        <View style={{ gap: 4 }}>
          <LoadingState label="Yerler aranıyor" />
          <T size="label" tone="muted" style={{ textAlign: "center" }}>{city ?? destination} için yerler aranıyor ve her biri haritada kontrol ediliyor. Yarım dakika kadar sürer.</T>
        </View>
      ) : q.error ? (
        <>
          <ErrorNote error={q.error} />
          <Button label="Yeniden dene" icon="refresh-cw" size="sm" variant="secondary" onPress={() => void q.refetch()} />
        </>
      ) : !q.data?.ideas.length ? (
        <T tone="muted">{city ?? destination} için haritada doğrulanabilen yer bulunamadı. Bir şehir adı dene ya da yer ara.</T>
      ) : (
        q.data.ideas.map((i) => (
          <Option key={i.match.providerPlaceId} title={i.name} selected={picked.has(i.match.providerPlaceId)} onPress={() => toggle(i)}
            detail={[i.city ?? i.match.city, i.why].filter(Boolean).join(" · ")} leading={<CategoryIcon category={i.category} />} />
        ))
      )}
      {!!q.data?.ideas.length && <T size="caption" tone="muted">Öneriler, her biri haritada bulundu. Gitmeden önce açılış saatlerine bak.</T>}
      <Button label={chosen.length ? `${plural(chosen.length, "yer")} ${action}` : "İstediğin yerleri işaretle"} icon="plus" size="lg" block
        disabled={!chosen.length || busy} busy={busy} onPress={() => onAdd(chosen, cityDays)} />
    </View>
  );
}

/** How to get between the trip's cities and around each one. Loaded only when asked, since it takes a few seconds. */
export function TravelTipsCard({ tripId, stamp }: { tripId: string; stamp: string }) {
  const [on, setOn] = useState(false);
  const q = useQuery({ queryKey: ["travel-tips", tripId, stamp], enabled: on, staleTime: 3_600_000, retry: 0, queryFn: () => api<TravelTips>(`/trips/${tripId}/travel-tips`) });
  if (!on) return <Button label="Ulaşım" icon="compass" variant="secondary" block onPress={() => setOn(true)} />;
  if (q.isPending) return <LoadingState label="Ulaşım bilgisi yükleniyor" />;
  if (q.error) return <ErrorNote error={q.error} />;
  const { legs, cities } = q.data;
  if (!legs.length && !cities.length) return <T tone="muted">Ulaşım önerisi için şehri belli yerler ekle.</T>;
  return (
    <View style={{ gap: 12 }}>
      {legs.map((l) => (
        <View key={`${l.from}-${l.to}`} style={{ gap: 4 }}>
          <T weight="semibold">{l.from} → {l.to}</T>
          {l.options.map((o, i) => (
            <T key={i} size="label" tone={i ? "muted" : undefined}>
              {modeName(o.mode)}{o.duration ? `, ${o.duration}` : ""}{o.cost ? `, ${o.cost}` : ""}{o.note ? `. ${o.note}` : ""}
            </T>
          ))}
        </View>
      ))}
      {cities.map((c) => (
        <View key={c.city} style={{ gap: 4 }}>
          <T weight="semibold">{c.city} içinde ulaşım</T>
          {c.tips.map((tip, i) => <T key={i} size="label">• {tip}</T>)}
        </View>
      ))}
      <T size="caption" tone="muted">Kabaca öneriler. Bilet almadan önce saatleri ve fiyatları kontrol et.</T>
    </View>
  );
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const modeNames: Record<string, string> = {
  walk: "Yürüyerek", metro: "Metro", train: "Tren", "high-speed train": "Hızlı tren", bus: "Otobüs", tram: "Tramvay",
  ferry: "Vapur", flight: "Uçak", taxi: "Taksi", car: "Araba",
};
const modeName = (m: string) => modeNames[m] ?? cap(m);
