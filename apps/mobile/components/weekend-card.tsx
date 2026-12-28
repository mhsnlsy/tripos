import { Linking, Pressable, View } from "react-native";
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { reminders, type WeekendPick } from "../modules/reminders/src";
import type { Place } from "../lib/api";
import { config } from "../lib/config";
import { categoryLabel, dateParts, mapsPlaceUrl } from "../lib/format";
import { usePeople } from "../lib/people";
import { setReminders, useReminderSettings } from "../lib/reminders";
import { useVisits } from "../lib/visits";
import { useMarkVisited } from "./friend";
import { Button, Card, CategoryIcon, IconButton, T } from "./ui";

/** "Cumartesi yağış görünmüyor, en çok 14°", or why an indoor place was chosen. Null when there was no forecast. */
export function weatherLine(p: WeekendPick): string | null {
  if (p.wet === null) return null;
  if (p.wet) return "Hafta sonu yağışlı görünüyor, burası kapalı bir yer.";
  const day = p.date && dateParts(p.date).weekday === "Cmt" ? "Cumartesi" : "Pazar";
  return `${day} yağış görünmüyor${p.maxC !== null ? `, en çok ${p.maxC}°` : ""}.`;
}

/** The weekend's one place, on Home from Friday noon until Sunday evening. The phone's side chooses it. */
export function WeekendCard({ places }: { places: Place[] }) {
  const s = useReminderSettings();
  const visits = useVisits();
  const people = usePeople();
  const mark = useMarkVisited();
  const q = useQuery({
    queryKey: ["weekend", places.length], enabled: s.weekend && !!reminders && !!places.length, staleTime: 10 * 60_000,
    queryFn: () => reminders!.weekend(config.anyDayIsWeekend),
  });
  const pick = q.data;
  const p = pick && places.find((x) => x.id === pick.id);
  if (!s.weekend || !pick || !p || visits[p.id] || s.hidden === pick.weekend) return null;
  const from = people.places[p.id];
  const weather = weatherLine(pick);
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Feather name={pick.wet ? "cloud-rain" : "sun"} size={14} color="#F0531C" />
        <T size="label" weight="medium" tone="accent" style={{ flex: 1 }}>Hafta sonu için</T>
        <IconButton icon="x" label="Bu hafta gösterme" onPress={() => setReminders({ hidden: pick.weekend })} />
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`${p.name} sayfasını aç`} onPress={() => router.push(`/place/${p.id}`)}
        style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <CategoryIcon category={p.category} large />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size="title" weight="semibold" lines={2}>{p.name}</T>
          <T size="label" tone="muted" lines={1}>{[categoryLabel[p.category] ?? "Yer", p.city, from && `Öneren: ${from}`].filter(Boolean).join(" · ")}</T>
        </View>
      </Pressable>
      {!!weather && <T>{weather}</T>}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Button label="Yol tarifi" icon="navigation" size="sm" onPress={() => { void Linking.openURL(mapsPlaceUrl(p)); }} />
        <Button label="Gittim" icon="check" size="sm" variant="secondary" onPress={() => mark(p)} />
      </View>
      {!!weather && <T size="caption" tone="faint">Hava tahmini: MET Norway</T>}
    </Card>
  );
}
