import { Linking, Pressable, View } from "react-native";
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { radius, space } from "@tripos/design-system";
import { T, fill, useGradients, type IconName } from "./ui";
import type { Trip } from "../lib/api";
import { categoryLabel, mapsPlaceUrl } from "../lib/format";
import { setVisited } from "../lib/visits";
import type { Today } from "../lib/today";

const WHITE = "#FFFFFF", SOFT = "rgba(255,255,255,0.88)";

/** A white button on the orange card. */
function CardButton({ icon, label, onPress, solid }: { icon: IconName; label: string; onPress: () => void; solid?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4}
      style={({ pressed }) => ({ flex: 1, minHeight: 48, borderRadius: 999, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
        backgroundColor: solid ? WHITE : "rgba(255,255,255,0.18)", borderWidth: solid ? 0 : 1, borderColor: "rgba(255,255,255,0.6)",
        transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      <Feather name={icon} size={17} color={solid ? "#C2338F" : WHITE} />
      <T weight="semibold" style={{ color: solid ? "#C2338F" : WHITE }}>{label}</T>
    </Pressable>
  );
}

/**
 * On a day of a dated trip, Home opens on this card: the next stop with one button for directions and one for "Gittim",
 * or what kind of day today is. A "Gittim" can be taken back from the card.
 */
export function TodayCard({ trip, today }: { trip: Trip; today: Today }) {
  const g = useGradients();
  const where = today.kind === "travel" ? null : today.base;
  const head = ["Bugün", `${today.day}. gün`, where].filter(Boolean).join(" · ");
  const undo = (today.kind === "stop" || today.kind === "done") ? today.last : null;
  return (
    <View style={{ borderRadius: radius.lg, padding: space.md, gap: 10, overflow: "hidden", backgroundColor: "#F0531C", ...fill(g.hero),
      boxShadow: "0px 8px 20px rgba(240, 83, 28, 0.25)" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Feather name="sun" size={14} color={SOFT} />
        <T size="label" weight="medium" style={{ color: SOFT, flex: 1 }} lines={1}>{head}</T>
        <T size="label" style={{ color: SOFT }} lines={1}>{trip.title}</T>
      </View>

      {today.kind === "stop" && (
        <>
          <View style={{ gap: 2 }}>
            <T size="label" style={{ color: SOFT }}>{`Sıradaki durak · ${today.done + 1}/${today.total}`}</T>
            <T size="title" weight="semibold" style={{ color: WHITE }} lines={2}>{today.stop.name}</T>
            <T size="label" style={{ color: SOFT }} lines={1}>
              {[today.stop.startTime, categoryLabel[today.stop.category] ?? "Yer", today.stop.address].filter(Boolean).join(" · ")}
            </T>
          </View>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {Array.from({ length: today.total }, (_, i) => (
              <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i < today.done ? WHITE : "rgba(255,255,255,0.3)" }} />
            ))}
          </View>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <CardButton icon="navigation" label="Yol tarifi" onPress={() => { void Linking.openURL(mapsPlaceUrl(today.stop)); }} />
            <CardButton icon="check" label="Gittim" solid onPress={() => setVisited(today.stop.itemId, true)} />
          </View>
        </>
      )}

      {today.kind === "done" && (
        <View style={{ gap: 2 }}>
          <T size="title" weight="semibold" style={{ color: WHITE }}>Bugünün durakları bitti</T>
          <T size="label" style={{ color: SOFT }}>
            {today.tomorrow ? `${today.total} durağın hepsine gittin. Yarın ilk durak: ${today.tomorrow.name}.` : `${today.total} durağın hepsine gittin.`}
          </T>
        </View>
      )}

      {today.kind === "travel" && (
        <View style={{ gap: 2 }}>
          <T size="title" weight="semibold" style={{ color: WHITE }}>Bugün yolculuk günü</T>
          <T size="label" style={{ color: SOFT }}>
            {[today.from && today.to ? `${today.from} → ${today.to}` : null, today.tomorrow ? `Yarın ilk durak: ${today.tomorrow.name}.` : null].filter(Boolean).join(". ")}
          </T>
        </View>
      )}

      {today.kind === "free" && (
        <View style={{ gap: 2 }}>
          <T size="title" weight="semibold" style={{ color: WHITE }}>{today.base ? `Bugün ${today.base}'da serbest gün` : "Bugün serbest gün"}</T>
          <T size="label" style={{ color: SOFT }}>
            {today.tomorrow ? `Bugüne durak eklemedin. Yarın ilk durak: ${today.tomorrow.name}.` : "Bugüne durak eklemedin. Plandan bu güne yer ekleyebilirsin."}
          </T>
        </View>
      )}

      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        {undo ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`${undo.name} için Gittim işaretini geri al`} hitSlop={8}
            onPress={() => setVisited(undo.itemId, false)} style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1, minHeight: 32 }}>
            <Feather name="rotate-ccw" size={13} color={SOFT} />
            <T size="label" style={{ color: SOFT }} lines={1}>{`Geri al: ${undo.name}`}</T>
          </Pressable>
        ) : <View />}
        <Pressable accessibilityRole="button" accessibilityLabel={`${trip.title} planını aç`} hitSlop={8} onPress={() => router.push(`/trip/${trip.id}`)}
          style={{ flexDirection: "row", alignItems: "center", gap: 4, minHeight: 32 }}>
          <T size="label" weight="semibold" style={{ color: WHITE }}>Planı aç</T>
          <Feather name="arrow-right" size={14} color={WHITE} />
        </Pressable>
      </View>
    </View>
  );
}
