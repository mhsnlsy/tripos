import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Trip, type TripDetail } from "../lib/api";
import { dateRange, plural } from "../lib/format";
import { Button, Chip, ErrorNote, IconTile, LoadingState, Option, Sheet, T, TextField } from "./ui";

/** Adds saved places to a trip: pick a trip (or start one), then a day, then it opens the trip. */
export function TripPicker({ placeIds, suggestion, onClose }: { placeIds: string[]; suggestion?: string | null; onClose: () => void }) {
  const qc = useQueryClient();
  const trips = useQuery({ queryKey: ["trips"], queryFn: () => api<{ items: Trip[] }>("/trips") });
  const [trip, setTrip] = useState<string | null>(null);
  const [title, setTitle] = useState(suggestion ?? "");
  const detail = useQuery({ queryKey: ["trip", trip], enabled: !!trip, queryFn: () => api<TripDetail>(`/trips/${trip}`) });
  const add = useMutation({
    mutationFn: async ({ tripId, dayId }: { tripId: string; dayId?: string }) => {
      const day = dayId ?? (await api<TripDetail>(`/trips/${tripId}`)).days[0]?.id;
      if (!day) throw new Error("This trip has no days yet.");
      for (const placeId of placeIds) await api(`/trip-days/${day}/places`, "POST", { placeId });
      return tripId;
    },
    onSuccess: (tripId) => {
      for (const k of ["trip", "trips", "places"]) void qc.invalidateQueries({ queryKey: [k] });
      onClose();
      router.push(`/trip/${tripId}`);
    },
  });
  const create = useMutation({
    mutationFn: (t: string) => api<{ id: string }>("/trips", "POST", { title: t, destination: t, startsOn: null, endsOn: null, notes: null }),
    onSuccess: (r) => add.mutate({ tripId: r.id }),
  });
  const busy = add.isPending || create.isPending;
  const what = plural(placeIds.length, "place");
  if (trip && detail.data && detail.data.days.length > 1) {
    return (
      <Sheet title={`Which day of ${detail.data.title}?`} onClose={onClose}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {detail.data.days.map((d) => <Chip key={d.id} label={`Day ${d.number} · ${plural(d.places.length, "stop")}`} onPress={() => add.mutate({ tripId: trip, dayId: d.id })} />)}
        </View>
        <T size="label" tone="muted">You can spread them over the days later with Plan my days.</T>
        {busy && <T tone="muted">Adding…</T>}
        <ErrorNote error={add.error} />
      </Sheet>
    );
  }
  return (
    <Sheet title={`Add ${what} to a trip`} onClose={onClose}>
      {trips.isPending || (trip && detail.isPending) ? <LoadingState /> : (
        <View style={{ gap: 8 }}>
          {trips.data?.items.map((t) => (
            <Option key={t.id} title={t.title} disabled={busy} leading={<IconTile icon="map" />}
              detail={[t.destination, dateRange(t.startsOn, t.endsOn), plural(t.placeCount, "stop")].filter(Boolean).join(" · ")}
              onPress={() => setTrip(t.id)} />
          ))}
        </View>
      )}
      {trip && detail.data && detail.data.days.length <= 1 && (
        <Button label={`Add to ${detail.data.title}`} size="lg" block busy={busy} disabled={busy} onPress={() => add.mutate({ tripId: trip })} />
      )}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <TextField style={{ flex: 1 }} value={title} onChangeText={setTitle} maxLength={80} placeholder="New trip, e.g. Istanbul" accessibilityLabel="New trip name"
          onSubmitEditing={() => title.trim() && create.mutate(title.trim())} />
        <Button label="Start trip" icon="plus" variant="secondary" disabled={!title.trim() || busy} onPress={() => create.mutate(title.trim())} />
      </View>
      <ErrorNote error={add.error ?? create.error ?? trips.error ?? detail.error} />
    </Sheet>
  );
}
