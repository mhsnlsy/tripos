import { useState } from "react";
import { Platform, Pressable, View } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Feather } from "@expo/vector-icons";
import { radius } from "@tripos/design-system";
import { dateRange, fromIso, isoDate, shortDate } from "../lib/format";
import { Button, ErrorNote, Field, T, TextField, usePalette } from "./ui";

export interface TripInput { title: string; destination: string | null; startsOn: string | null; endsOn: string | null; notes: string | null }

function DateField({ label, value, min, onChange }: { label: string; value: string | null; min?: string | null; onChange: (v: string | null) => void }) {
  const c = usePalette();
  const [open, setOpen] = useState(false);
  return (
    <Field label={label}>
      <View style={{ flexDirection: "row", alignItems: "center", minHeight: 46, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value ? shortDate(value) : "not set"}`} onPress={() => setOpen(true)}
          style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, minHeight: 46 }}>
          <Feather name="calendar" size={15} color={c.textMuted} />
          <T tone={value ? "default" : "faint"}>{value ? shortDate(value) : "Pick a date"}</T>
        </Pressable>
        {value && <Pressable accessibilityRole="button" accessibilityLabel={`Clear ${label}`} hitSlop={8} onPress={() => onChange(null)} style={{ paddingHorizontal: 12 }}><Feather name="x" size={15} color={c.textMuted} /></Pressable>}
      </View>
      {open && (
        <DateTimePicker mode="date" value={value ? fromIso(value) : min ? fromIso(min) : new Date()} minimumDate={min ? fromIso(min) : undefined}
          display={Platform.OS === "ios" ? "inline" : "default"}
          onChange={(e, d) => { setOpen(false); if (e.type === "set" && d) onChange(isoDate(d)); }} />
      )}
    </Field>
  );
}

export function TripForm({ initial, action, busy, error, onSubmit }: { initial?: TripInput; action: string; busy: boolean; error: unknown; onSubmit: (t: TripInput) => void }) {
  const [t, setT] = useState<TripInput>(initial ?? { title: "", destination: null, startsOn: null, endsOn: null, notes: null });
  const set = (k: "title" | "destination" | "notes") => (v: string) => setT({ ...t, [k]: v || (k === "title" ? "" : null) });
  return (
    <View style={{ gap: 14 }}>
      <Field label="Name"><TextField value={t.title} onChangeText={set("title")} maxLength={120} placeholder="Spring in Rome" accessibilityLabel="Trip name" autoFocus={!initial} /></Field>
      <Field label="Destination"><TextField value={t.destination ?? ""} onChangeText={set("destination")} maxLength={200} placeholder="Rome, Italy" accessibilityLabel="Destination" /></Field>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}><DateField label="From" value={t.startsOn} onChange={(v) => setT({ ...t, startsOn: v, endsOn: v && t.endsOn && t.endsOn < v ? v : t.endsOn })} /></View>
        <View style={{ flex: 1 }}><DateField label="To" value={t.endsOn} min={t.startsOn} onChange={(v) => setT({ ...t, endsOn: v })} /></View>
      </View>
      {(t.startsOn || t.endsOn) && <T size="label" tone="muted">{dateRange(t.startsOn, t.endsOn)}</T>}
      <Field label="Notes"><TextField multiline value={t.notes ?? ""} onChangeText={set("notes")} maxLength={5000} placeholder="Flight times, ideas, people to call" /></Field>
      <Button label={busy ? "Saving…" : action} size="lg" block disabled={!t.title.trim() || busy} onPress={() => onSubmit(t)} />
      <ErrorNote error={error} />
    </View>
  );
}
