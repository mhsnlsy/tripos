import { useEffect, useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TripForm, type TripInput } from "../../components/trip-form";
import { Button, DateBox, EmptyState, ErrorState, List, LoadingState, Pill, Row, Screen, SectionHead, Sheet, SignedIn } from "../../components/ui";
import { api, type Trip } from "../../lib/api";
import { dateParts, dateRange, plural, tripTiming } from "../../lib/format";

function TripList({ items }: { items: Trip[] }) {
  return (
    <List>
      {items.map((t, i) => {
        const timing = tripTiming(t.startsOn, t.endsOn);
        const d = t.startsOn ? dateParts(t.startsOn) : null;
        return (
          <Row key={t.id} last={i === items.length - 1} title={t.title} onPress={() => router.push(`/trip/${t.id}`)}
            detail={[t.destination, dateRange(t.startsOn, t.endsOn), plural(t.placeCount, "yer")].filter(Boolean).join(" · ")}
            leading={<DateBox month={d?.month} day={d?.day} />}
            trailing={timing.state !== "undated" ? <Pill label={timing.label} tone={timing.state === "now" ? "accent" : "plain"} /> : undefined} />
        );
      })}
    </List>
  );
}

function Trips() {
  const params = useLocalSearchParams<{ new?: string }>();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["trips"], queryFn: () => api<{ items: Trip[] }>("/trips") });
  const [open, setOpen] = useState(false);
  useEffect(() => { if (params.new) setOpen(true); }, [params.new]);
  const create = useMutation({
    mutationFn: (t: TripInput) => api<{ id: string }>("/trips", "POST", t),
    onSuccess: (r) => { setOpen(false); void qc.invalidateQueries({ queryKey: ["trips"] }); router.push(`/trip/${r.id}`); },
  });
  const items = q.data?.items ?? [];
  const past = items.filter((t) => tripTiming(t.startsOn, t.endsOn).state === "past");
  const ahead = items.filter((t) => !past.includes(t));
  return (
    <Screen title="Gezilerim" meta={items.length ? `${plural(ahead.length, "yaklaşan gezi")}${past.length ? ` · ${past.length} geçmiş` : ""}` : undefined}
      actions={<Button label="Yeni gezi" icon="plus" size="sm" onPress={() => setOpen(true)} />} onRefresh={() => void q.refetch()} refreshing={q.isRefetching}>
      {!!q.error && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
      {q.isPending && <LoadingState />}
      {q.data && !items.length && (
        <EmptyState icon="navigation" title="Kaydettiğin yerlerle bir gezi planla" body="Gezine bir ad ve tarih ver, yerleri ekle. TripOS onları günlere böler ve her gün için rota çıkarır.">
          <Button label="Gezi oluştur" icon="plus" onPress={() => setOpen(true)} />
        </EmptyState>
      )}
      {!!ahead.length && <View style={{ gap: 10 }}><SectionHead title="Yaklaşan" /><TripList items={ahead} /></View>}
      {!!past.length && <View style={{ gap: 10 }}><SectionHead title="Geçmiş" /><TripList items={past} /></View>}
      {open && <Sheet title="Yeni gezi" onClose={() => setOpen(false)}><TripForm action="Geziyi oluştur" busy={create.isPending} error={create.error} onSubmit={(t) => create.mutate(t)} /></Sheet>}
    </Screen>
  );
}
export default function Page() { return <SignedIn title="Gezilerim"><Trips /></SignedIn>; }
