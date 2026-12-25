import { createContext, useEffect, useState, type ComponentProps, type ReactNode } from "react";
import {
  ActivityIndicator, Animated, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, Text, TextInput, View,
  useColorScheme, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import { gradients, radius, space, themes, type, type Gradients, type Palette } from "@tripos/design-system";
import { useSession } from "../lib/supabase";

export const usePalette = (): Palette => themes[useColorScheme() === "dark" ? "dark" : "light"];
export const useGradients = (): Gradients => gradients[useColorScheme() === "dark" ? "dark" : "light"];
/** A soft colour transition behind a view; the flat colour under it stays as a fallback. */
export const fill = (gradient: string | undefined): ViewStyle => (gradient ? { experimental_backgroundImage: gradient } : {});
export const font = { regular: "Geist_400Regular", medium: "Geist_500Medium", semibold: "Geist_600SemiBold" };
export type IconName = ComponentProps<typeof Feather>["name"];

type Tone = "default" | "muted" | "faint" | "accent" | "positive" | "negative" | "caution";
export function T({ children, size = "body", weight = "regular", tone = "default", style, lines, onPress, selectable }: {
  children: ReactNode; size?: keyof typeof type; weight?: keyof typeof font; tone?: Tone; style?: StyleProp<TextStyle>; lines?: number; onPress?: () => void; selectable?: boolean;
}) {
  const c = usePalette();
  const color = { default: c.text, muted: c.textMuted, faint: c.textFaint, accent: c.accent, positive: c.positive, negative: c.negative, caution: c.caution }[tone];
  const t = type[size];
  return (
    <Text numberOfLines={lines} onPress={onPress} selectable={selectable} accessibilityRole={onPress ? "link" : undefined}
      style={[{ color, fontFamily: font[weight], fontSize: t.size, lineHeight: t.line, letterSpacing: size === "display" ? -0.8 : size === "title" ? -0.3 : 0 }, style]}>
      {children}
    </Text>
  );
}

/** A full screen: safe area, optional back button, title and actions, pull to refresh. */
/** A map tells the page around it to stop scrolling while a finger is on the map. */
export const MapTouch = createContext<(on: boolean) => void>(() => {});

export function Screen({ title, meta, back, actions, children, onRefresh, refreshing, scroll = true, pad = true }: {
  title?: string; meta?: string; back?: boolean | string; actions?: ReactNode; children: ReactNode;
  onRefresh?: () => void; refreshing?: boolean; scroll?: boolean; pad?: boolean;
}) {
  const c = usePalette();
  const g = useGradients();
  const inset = useSafeAreaInsets();
  const head = (title || back || actions) && (
    <View style={{ gap: space.sm, paddingHorizontal: pad ? 0 : space.lg }}>
      {(back || actions) && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 36 }}>
          {back && (
            <Pressable accessibilityRole="button" accessibilityLabel="Geri" hitSlop={10} onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
              style={{ flexDirection: "row", alignItems: "center", gap: 4, marginLeft: -4 }}>
              <Feather name="chevron-left" size={20} color={c.textMuted} />
              <T tone="muted" size="label">{typeof back === "string" ? back : "Geri"}</T>
            </Pressable>
          )}
          <View style={{ flex: 1 }} />
          {actions}
        </View>
      )}
      {!!meta && <T size="label" tone="muted">{meta}</T>}
      {!!title && <T size="display" weight="semibold">{title}</T>}
    </View>
  );
  const top = inset.top + (back || actions ? space.sm : space.lg);
  const [held, setHeld] = useState(false);
  if (!scroll)
    return <View style={[{ flex: 1, backgroundColor: c.background, paddingTop: top, gap: space.md }, fill(g.screen)]}>{head}<View style={{ flex: 1 }}>{children}</View></View>;
  return (
    <MapTouch.Provider value={setHeld}>
    <ScrollView style={[{ backgroundColor: c.background }, fill(g.screen)]} keyboardShouldPersistTaps="handled" scrollEnabled={!held}
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={c.accent} colors={[c.accent]} /> : undefined}
      contentContainerStyle={{ padding: pad ? space.lg : 0, paddingTop: top, paddingBottom: space.xxl * 2, gap: space.lg }}>
      {head}
      {children}
    </ScrollView>
    </MapTouch.Provider>
  );
}

type Variant = "primary" | "secondary" | "ghost" | "danger" | "accent";
export function Button({ label, onPress, disabled, variant = "primary", size, icon, busy, block, accessibilityLabel }: {
  label: string; onPress: () => void; disabled?: boolean; variant?: Variant; size?: "sm" | "lg"; icon?: IconName; busy?: boolean; block?: boolean; accessibilityLabel?: string;
}) {
  const c = usePalette();
  const g = useGradients();
  const glow = variant === "primary" || variant === "accent";
  const bg = { primary: c.accent, secondary: c.surface, ghost: "transparent", danger: c.negative, accent: c.accent }[variant];
  const fg = { primary: "#FFFFFF", secondary: c.text, ghost: c.textMuted, danger: "#FFFFFF", accent: "#FFFFFF" }[variant];
  const h = size === "sm" ? 36 : size === "lg" ? 52 : 44;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} disabled={disabled || busy} onPress={onPress}
      style={({ pressed }) => ({
        minHeight: h, borderRadius: radius.md, paddingHorizontal: size === "sm" ? 12 : 16, flexDirection: "row", gap: 6,
        alignItems: "center", justifyContent: "center", backgroundColor: bg, alignSelf: block ? "stretch" : "flex-start",
        borderWidth: variant === "secondary" ? 1 : 0, borderColor: c.borderStrong, opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
        transform: [{ scale: pressed && !disabled ? 0.98 : 1 }],
        ...fill(glow ? g.accent : variant === "secondary" ? g.surface : undefined),
        ...(glow && !disabled ? { boxShadow: "0px 6px 16px rgba(240, 83, 28, 0.28)" } : {}),
      })}>
      {busy ? <ActivityIndicator size="small" color={fg} /> : icon && <Feather name={icon} size={size === "sm" ? 14 : 16} color={fg} />}
      <Text style={{ color: fg, fontFamily: font.medium, fontSize: size === "sm" ? 13.5 : 15 }}>{label}</Text>
    </Pressable>
  );
}

export function IconButton({ icon, label, onPress, disabled, bordered, tint }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean; bordered?: boolean; tint?: string }) {
  const c = usePalette();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={6} disabled={disabled} onPress={onPress}
      style={({ pressed }) => ({ width: 40, height: 40, borderRadius: radius.md, alignItems: "center", justifyContent: "center",
        borderWidth: bordered ? 1 : 0, borderColor: c.border, backgroundColor: pressed ? c.surfaceMuted : bordered ? c.surface : "transparent", opacity: disabled ? 0.35 : 1 })}>
      <Feather name={icon} size={18} color={tint ?? c.textMuted} />
    </Pressable>
  );
}

export function TextField({ multiline, style, ...props }: TextInputProps) {
  const c = usePalette();
  return (
    <TextInput placeholderTextColor={c.textFaint} {...props} multiline={multiline}
      style={[{ minHeight: multiline ? 96 : 46, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, paddingHorizontal: 14,
        paddingVertical: multiline ? 12 : 0, textAlignVertical: multiline ? "top" : "center", color: c.text, backgroundColor: c.surface,
        fontFamily: font.regular, fontSize: 15 }, style]} />
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <View style={{ gap: 6 }}><T size="label" weight="medium">{label}</T>{children}</View>;
}

export function Card({ children, style, onPress, focused, accessibilityLabel }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; focused?: boolean; accessibilityLabel?: string }) {
  const c = usePalette();
  const g = useGradients();
  const base: ViewStyle = { backgroundColor: c.surface, borderRadius: radius.lg, padding: space.md, gap: space.sm, borderWidth: 1, borderColor: focused ? c.accent : c.border, ...fill(g.surface) };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={({ pressed }) => [base, pressed && { backgroundColor: c.surfaceMuted, ...fill(g.surfacePressed), transform: [{ scale: 0.99 }] }, style]}>{children}</Pressable>;
}

/** A tappable list row: leading icon, title and detail, trailing content. */
export function Row({ title, detail, leading, trailing, onPress, last }: { title: string; detail?: string | null; leading?: ReactNode; trailing?: ReactNode; onPress?: () => void; last?: boolean }) {
  const c = usePalette();
  return (
    <Pressable accessibilityRole={onPress ? "button" : undefined} disabled={!onPress} onPress={onPress}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: space.md,
        backgroundColor: pressed ? c.surfaceMuted : "transparent", borderBottomWidth: last ? 0 : 1, borderColor: c.border })}>
      {leading}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T weight="medium" lines={1}>{title}</T>
        {!!detail && <T size="label" tone="muted" lines={1}>{detail}</T>}
      </View>
      {trailing}
    </Pressable>
  );
}
export function List({ children }: { children: ReactNode }) {
  const c = usePalette();
  const g = useGradients();
  return <View style={{ backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, overflow: "hidden", ...fill(g.surface) }}>{children}</View>;
}

export type PillTone = "plain" | "accent" | "positive" | "caution" | "negative" | "high" | "medium" | "low";
export function Pill({ label, tone = "plain" }: { label: string; tone?: PillTone }) {
  const c = usePalette();
  const [bg, fg] = ({
    plain: [c.surfaceMuted, c.textMuted], accent: [c.accentSoft, c.accent], positive: [c.positiveSoft, c.positive],
    caution: [c.cautionSoft, c.caution], negative: [c.negativeSoft, c.negative],
    high: [c.positiveSoft, c.positive], medium: [c.cautionSoft, c.caution], low: [c.surfaceMuted, c.textMuted],
  } as Record<PillTone, [string, string]>)[tone];
  return (
    <View style={{ backgroundColor: bg, borderRadius: radius.full, paddingHorizontal: 9, paddingVertical: 3 }}>
      <Text style={{ color: fg, fontFamily: font.medium, fontSize: 12 }}>{label}</Text>
    </View>
  );
}

const catIcons: Record<string, ComponentProps<typeof MaterialCommunityIcons>["name"]> = {
  restaurant: "silverware-fork-knife", cafe: "coffee-outline", bar: "glass-cocktail", hotel: "bed-outline", museum: "bank-outline",
  historic: "castle", nature: "pine-tree", neighborhood: "city-variant-outline", viewpoint: "binoculars", beach: "beach",
  attraction: "star-four-points-outline", shop: "shopping-outline",
};
export function CategoryIcon({ category, large }: { category: string; large?: boolean }) {
  const c = usePalette();
  const g = useGradients();
  const s = large ? 40 : 34;
  return (
    <View style={{ width: s, height: s, borderRadius: radius.md, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center", ...fill(g.accentSoft) }}>
      <MaterialCommunityIcons name={catIcons[category] ?? "map-marker-outline"} size={large ? 20 : 17} color={c.accent} />
    </View>
  );
}
export function IconTile({ icon, size = 34 }: { icon: IconName; size?: number }) {
  const c = usePalette();
  const g = useGradients();
  return <View style={{ width: size, height: size, borderRadius: radius.md, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center", ...fill(g.accentSoft) }}><Feather name={icon} size={16} color={c.accent} /></View>;
}

export function Segmented<V extends string>({ value, options, onChange }: { value: V; options: [V, string][]; onChange: (v: V) => void }) {
  const c = usePalette();
  const g = useGradients();
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: "row", backgroundColor: c.surfaceMuted, borderRadius: radius.md, padding: 3 }}>
      {options.map(([v, label]) => (
        <Pressable key={v} accessibilityRole="tab" accessibilityState={{ selected: v === value }} onPress={() => onChange(v)}
          style={{ flex: 1, paddingVertical: 7, paddingHorizontal: 6, borderRadius: radius.sm, alignItems: "center", backgroundColor: v === value ? c.surface : "transparent", ...fill(v === value ? g.surface : undefined) }}>
          <T size="label" weight="medium" lines={1} tone={v === value ? "default" : "muted"}>{label}</T>
        </Pressable>
      ))}
    </View>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  const c = usePalette();
  const g = useGradients();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
      style={{ minHeight: 34, justifyContent: "center", borderRadius: radius.full, borderWidth: 1, borderColor: selected ? "transparent" : c.border, backgroundColor: selected ? c.accent : c.surface, paddingHorizontal: 12, paddingVertical: 7,
        ...fill(selected ? g.accent : g.surface) }}>
      <Text style={{ color: selected ? "#FFFFFF" : c.text, fontFamily: font.medium, fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

export const ErrorNote = ({ error }: { error: unknown }) =>
  error ? <T tone="negative" size="label">{error instanceof Error ? error.message : "Bir şeyler ters gitti."}</T> : null;

/** A screen that could not load: what happened in plain words, and a way to try again. */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const offline = error instanceof Error && /bağlantı/i.test(error.message);
  return (
    <EmptyState icon={offline ? "wifi-off" : "alert-circle"} title={offline ? "İnternet bağlantın yok gibi" : "Bu ekran yüklenemedi"}
      body={error instanceof Error ? error.message : "Bir şeyler ters gitti. Lütfen yeniden dene."}>
      {onRetry && <Button label="Yeniden dene" icon="refresh-cw" onPress={onRetry} />}
    </EmptyState>
  );
}

type ToastListener = (message: string | null) => void;
const toastListeners = new Set<ToastListener>();
/** Shows a short confirmation at the bottom of the screen, like "Added to Rome". */
export function toast(message: string) { for (const l of toastListeners) l(message); }

/** Mounted once at the root. Shows the latest toast for a few seconds, above the tab bar. */
export function ToastHost() {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const [message, setMessage] = useState<string | null>(null);
  const [opacity] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show: ToastListener = (m) => {
      setMessage(m);
      clearTimeout(timer);
      Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }).start();
      timer = setTimeout(() => Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: true }).start(() => setMessage(null)), 2600);
    };
    toastListeners.add(show);
    return () => { toastListeners.delete(show); clearTimeout(timer); };
  }, [opacity]);
  if (!message) return null;
  return (
    <Animated.View pointerEvents="none" accessibilityLiveRegion="polite" accessibilityRole="alert"
      style={{ position: "absolute", left: space.lg, right: space.lg, bottom: inset.bottom + 72, alignItems: "center", opacity,
        transform: [{ translateY: opacity.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 12, borderRadius: radius.full,
        backgroundColor: c.ink, boxShadow: "0px 6px 18px rgba(0, 0, 0, 0.22)" }}>
        <Feather name="check-circle" size={16} color={c.onInk} />
        <Text style={{ color: c.onInk, fontFamily: font.medium, fontSize: 14 }}>{message}</Text>
      </View>
    </Animated.View>
  );
}

export function Notice({ children, icon = "info" }: { children: ReactNode; icon?: IconName }) {
  const c = usePalette();
  const g = useGradients();
  return (
    <View style={{ flexDirection: "row", gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: c.surfaceMuted, ...fill(g.accentSoft) }}>
      <Feather name={icon} size={15} color={c.textMuted} style={{ marginTop: 3 }} />
      <T size="label" tone="muted" style={{ flex: 1 }}>{children}</T>
    </View>
  );
}

export function LoadingState({ label = "Yükleniyor" }: { label?: string }) {
  const c = usePalette();
  return <View accessibilityRole="progressbar" accessibilityLabel={label} style={{ padding: space.xl, alignItems: "center" }}><ActivityIndicator color={c.accent} /></View>;
}

export function EmptyState({ icon, title, body, children }: { icon?: IconName; title: string; body: string; children?: ReactNode }) {
  const c = usePalette();
  const g = useGradients();
  return (
    <View style={{ paddingVertical: space.xl, paddingHorizontal: space.lg, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, gap: space.sm, alignItems: "center", ...fill(g.surface) }}>
      {icon && <View style={{ width: 44, height: 44, borderRadius: radius.full, backgroundColor: c.accent, alignItems: "center", justifyContent: "center", marginBottom: 4, ...fill(g.hero) }}><Feather name={icon} size={19} color="#FFFFFF" /></View>}
      <T size="title" weight="semibold" style={{ textAlign: "center" }}>{title}</T>
      <T tone="muted" style={{ textAlign: "center" }}>{body}</T>
      {children && <View style={{ marginTop: space.sm, gap: space.sm, alignItems: "center" }}>{children}</View>}
    </View>
  );
}

export function SectionHead({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
      <T size="title" weight="semibold">{title}</T>
      {action && onAction && (
        <Pressable accessibilityRole="button" accessibilityLabel={action} onPress={onAction} hitSlop={12} style={{ paddingVertical: 4, paddingLeft: 8 }}>
          <T size="label" weight="medium" tone="accent">{action}</T>
        </Pressable>
      )}
    </View>
  );
}

/** A bottom sheet over the current screen. */
export function Sheet({ title, onClose, children, scroll = true }: { title: string; onClose: () => void; children: ReactNode; scroll?: boolean }) {
  const c = usePalette();
  const g = useGradients();
  const inset = useSafeAreaInsets();
  const [shown, setShown] = useState(false);
  useEffect(() => setShown(true), []);
  const body = <View style={{ gap: space.md }}>{children}</View>;
  return (
    <Modal visible={shown} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <Pressable accessibilityLabel="Kapat" style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.35)" }} onPress={onClose} />
        <View style={{ maxHeight: "88%", backgroundColor: c.background, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingBottom: inset.bottom + space.md, ...fill(g.sheet) }}>
          <View style={{ alignItems: "center", paddingTop: 8 }}><View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: c.borderStrong }} /></View>
          <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.sm, gap: space.sm }}>
            <T size="title" weight="semibold" style={{ flex: 1 }} lines={2}>{title}</T>
            <IconButton icon="x" label="Kapat" onPress={onClose} />
          </View>
          {scroll
            ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.md }}>{body}</ScrollView>
            : <View style={{ paddingHorizontal: space.lg, flexShrink: 1 }}>{body}</View>}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Option({ title, detail, leading, onPress, disabled, selected }: { title: string; detail?: string | null; leading?: ReactNode; onPress: () => void; disabled?: boolean; selected?: boolean }) {
  const c = usePalette();
  const g = useGradients();
  return (
    <Pressable accessibilityRole={selected === undefined ? "button" : "checkbox"} accessibilityState={selected === undefined ? undefined : { checked: selected }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: selected ? c.accent : c.border,
        backgroundColor: pressed ? c.surfaceMuted : c.surface, opacity: disabled ? 0.5 : 1,
        ...fill(pressed ? g.surfacePressed : selected ? g.accentSoft : g.surface) })}>
      {leading}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T weight="medium" lines={1}>{title}</T>
        {!!detail && <T size="label" tone="muted" lines={2}>{detail}</T>}
      </View>
      {selected !== undefined && (
        <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: selected ? c.accent : c.borderStrong, backgroundColor: selected ? c.accent : "transparent", alignItems: "center", justifyContent: "center", ...fill(selected ? g.accent : undefined) }}>
          {selected && <Feather name="check" size={13} color="#FFFFFF" />}
        </View>
      )}
    </Pressable>
  );
}

export function DateBox({ month, day }: { month?: string; day?: number | string }) {
  const c = usePalette();
  const g = useGradients();
  return (
    <View style={{ width: 44, height: 46, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, alignItems: "center", justifyContent: "center", ...fill(g.accentSoft) }}>
      <Text style={{ color: month ? c.accent : c.textFaint, fontFamily: font.semibold, fontSize: 10, letterSpacing: 0.4 }}>{month ?? "?"}</Text>
      <Text style={{ color: c.text, fontFamily: font.semibold, fontSize: 17, lineHeight: 20 }}>{day ?? "–"}</Text>
    </View>
  );
}

/** Shows children only to a signed-in person; otherwise a short prompt to sign in. */
export function SignedIn({ title, children }: { title: string; children: ReactNode }) {
  const session = useSession();
  if (session === undefined) return <Screen><LoadingState /></Screen>;
  if (!session)
    return (
      <Screen title={title}>
        <EmptyState icon="lock" title="Görmek için giriş yap" body="Yerlerin, koleksiyonların ve gezilerin hesabında saklanıyor.">
          <Button label="Giriş yap" onPress={() => router.push("/profile")} />
        </EmptyState>
      </Screen>
    );
  return <>{children}</>;
}
