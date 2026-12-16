import type { ReactNode } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, TextInput, View, useColorScheme, type TextInputProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { elevation, radius, space, themes, type } from "@tripos/design-system";

export const usePalette = () => themes[useColorScheme() === "dark" ? "dark" : "light"];
export const serif = Platform.select({ ios: "Georgia", android: "serif", default: "Georgia" });

export function Screen({ title, eyebrow, children }: { title: string; eyebrow?: string; children: ReactNode }) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  return (
    <ScrollView style={{ backgroundColor: c.background }} contentContainerStyle={{ padding: space.lg, paddingTop: inset.top + space.xl, gap: space.lg }}>
      <View style={{ gap: space.sm }}>
        {eyebrow && <Text style={{ color: c.accent, fontSize: type.caption.size, letterSpacing: 1.6, textTransform: "uppercase" }}>{eyebrow}</Text>}
        <Text accessibilityRole="header" style={{ color: c.text, fontFamily: serif, fontSize: type.display.size, lineHeight: type.display.line }}>{title}</Text>
      </View>
      {children}
    </ScrollView>
  );
}
export function Card({ children }: { children: ReactNode }) {
  const c = usePalette();
  const e = elevation.raised;
  return <View style={{ backgroundColor: c.surface, borderRadius: radius.lg, padding: space.lg, gap: space.sm, boxShadow: `0 ${e.y}px ${e.blur}px rgba(0,0,0,${e.opacity})` }}>{children}</View>;
}
export function Button({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const c = usePalette();
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 48, borderRadius: radius.full, alignItems: "center", justifyContent: "center", backgroundColor: c.accent, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 })}>
      <Text style={{ color: c.onAccent, fontSize: type.body.size, fontWeight: "500" }}>{label}</Text>
    </Pressable>
  );
}
export function TextField(props: TextInputProps) {
  const c = usePalette();
  return <TextInput placeholderTextColor={c.textMuted} {...props} style={{ minHeight: 48, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, paddingHorizontal: space.md, color: c.text, backgroundColor: c.background }} />;
}
export function Body({ children, muted, onPress }: { children: ReactNode; muted?: boolean; onPress?: () => void }) {
  const c = usePalette();
  return <Text onPress={onPress} accessibilityRole={onPress ? "button" : undefined} style={{ color: onPress ? c.accent : muted ? c.textMuted : c.text, fontSize: type.body.size, lineHeight: type.body.line }}>{children}</Text>;
}
export function Heading({ children }: { children: ReactNode }) {
  const c = usePalette();
  return <Text style={{ color: c.text, fontFamily: serif, fontSize: type.title.size, lineHeight: type.title.line }}>{children}</Text>;
}
export function PlaceRow({ name, detail, confidence }: { name: string; detail: string; confidence: "High" | "Medium" | "Low" }) {
  const c = usePalette();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: space.md, borderBottomWidth: 1, borderColor: c.border }}>
      <View style={{ flex: 1 }}><Text style={{ color: c.text, fontWeight: "600" }}>{name}</Text><Text style={{ color: c.textMuted }}>{detail}</Text></View>
      <Text style={{ color: c.text, backgroundColor: c.surfaceMuted, borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 4, fontSize: type.caption.size }}>{confidence} confidence</Text>
    </View>
  );
}
export function EmptyState({ title, body }: { title: string; body: string }) {
  const c = usePalette();
  return (
    <View style={{ paddingVertical: space.xxl, paddingHorizontal: space.lg, borderRadius: radius.lg, borderWidth: 1, borderStyle: "dashed", borderColor: c.border, gap: space.sm, alignItems: "center" }}>
      <Heading>{title}</Heading>
      <Text style={{ color: c.textMuted, textAlign: "center", lineHeight: type.body.line }}>{body}</Text>
    </View>
  );
}
export function LoadingState({ label = "Loading" }: { label?: string }) {
  const c = usePalette();
  return <View accessibilityRole="progressbar" accessibilityLabel={label} style={{ padding: space.xl }}><ActivityIndicator color={c.accent} /></View>;
}
