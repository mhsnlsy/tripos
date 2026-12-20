import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Trip, type TripDetail } from "../lib/api";
import { dateRange, plural } from "../lib/format";
import { MAX_DAYS, arrangeDays, dateDays } from "../lib/trip-plan";
import { Button, Chip, ErrorNote, IconTile, LoadingState, Option, Sheet, T, TextField, toast } from "./ui";

/** Adds saved places to a trip: pick a trip (or start one), then a day, then it opens the trip. */
export function TripPicker({ placeIds, suggestion, onClose }: { placeIds: string[]; suggestion?: string | null; onClose: () => void }) {
  const qc = useQueryClient();
  const trips = useQuery({ queryKey: ["trips"], queryFn: () => api<{ items: Trip[] }>("/trips") });
  const [trip, setTrip] = useState<string | null>(null);
  const [title, setTitle] = useState(suggestion ?? "");
  const detail = useQuery({ queryKey: ["trip", trip], enabled: !!trip, queryFn: () => api<TripDetail>(`/trips/${trip}`) });
  const add = useMutation({
    mutationFn: async ({ tripId, dayId, spread }: { tripId: string; dayId?: string; spread?: boolean }) => {
      const t = await api<TripDetail>(`/trips/${tripId}`);
      const day = dayId ?? t.days[0]?.id;
      if (!day) throw new Error("Bu gezinin henüz günü yok.");
      for (const placeId of placeIds) {
        try { await api(`/trip-days/${day}/places`, "POST", { placeId }); } catch (err) {
          // Already planned on that day: nothing to add.
          if ((err as { status?: number }).status !== 409) throw err;
        }
      }
      // Spread the whole trip again by city and distance, so new places land on sensible days.
      if (spread) await arrangeDays(tripId, Math.min(MAX_DAYS, dateDays(t) ?? t.days.length));
      return tripId;
    },
    onSuccess: (tripId) => {
      for (const k of ["trip", "trips", "places"]) void qc.invalidateQueries({ queryKey: [k] });
      toast(`${what} geziye eklendi`);
      onClose();
      router.push(`/trip/${tripId}`);
    },
  });
  const create = useMutation({
    mutationFn: (t: string) => api<{ id: string }>("/trips", "POST", { title: t, destination: t, startsOn: null, endsOn: null, notes: null }),
    onSuccess: (r) => add.mutate({ tripId: r.id }),
  });
  const busy = add.isPending || create.isPending;
  const what = plural(placeIds.length, "yer");
  if (trip && detail.data && detail.data.days.length > 1) {
    return (
      <Sheet title={`${detail.data.title}: hangi güne?`} onClose={onClose}>
        <Button label={`${plural(Math.min(MAX_DAYS, dateDays(detail.data) ?? detail.data.days.length), "gün")}e dağıt`} icon="shuffle" size="lg" block busy={busy} disabled={busy}
          onPress={() => add.mutate({ tripId: trip, spread: true })} />
        <T size="label" tone="muted">Yerleri şehre ve mesafeye göre günlere yerleştiririm, girdiğin saatler aynı kalır. İstersen günü kendin seç:</T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {detail.data.days.map((d) => <Chip key={d.id} label={`${d.number}. gün · ${plural(d.places.length, "durak")}`} onPress={() => add.mutate({ tripId: trip, dayId: d.id })} />)}
        </View>
        {busy && <T tone="muted">Ekleniyor…</T>}
        <ErrorNote error={add.error} />
      </Sheet>
    );
  }
  return (
    <Sheet title={`${what} bir geziye ekle`} onClose={onClose}>
      {trips.isPending || (trip && detail.isPending) ? <LoadingState /> : (
        <View style={{ gap: 8 }}>
          {trips.data?.items.map((t) => (
            <Option key={t.id} title={t.title} disabled={busy} leading={<IconTile icon="map" />}
              detail={[t.destination, dateRange(t.startsOn, t.endsOn), plural(t.placeCount, "durak")].filter(Boolean).join(" · ")}
              onPress={() => setTrip(t.id)} />
          ))}
        </View>
      )}
      {trip && detail.data && detail.data.days.length <= 1 && (
        <Button label={`${detail.data.title} gezisine ekle`} size="lg" block busy={busy} disabled={busy} onPress={() => add.mutate({ tripId: trip, spread: (dateDays(detail.data!) ?? 1) > 1 })} />
      )}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <TextField style={{ flex: 1 }} value={title} onChangeText={setTitle} maxLength={80} placeholder="Yeni gezi, ör. İstanbul" accessibilityLabel="Yeni gezinin adı"
          onSubmitEditing={() => title.trim() && create.mutate(title.trim())} />
        <Button label="Gezi başlat" icon="plus" variant="secondary" disabled={!title.trim() || busy} onPress={() => create.mutate(title.trim())} />
      </View>
      <ErrorNote error={add.error ?? create.error ?? trips.error ?? detail.error} />
    </Sheet>
  );
}
