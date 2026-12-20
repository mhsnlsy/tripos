import { useState } from "react";
import { Image, Pressable, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { radius, space } from "@tripos/design-system";
import { Composer } from "../../components/composer";
import { PlaceMap } from "../../components/place-map";
import {
  Button, Card, CategoryIcon, DateBox, ErrorState, IconTile, List, LoadingState, Pill, Row, Screen, SectionHead, T, usePalette, type IconName, type PillTone,
  fill, useGradients,
} from "../../components/ui";
import { api, type Analysis, type Collection, type HomeData, type Trip } from "../../lib/api";
import { dateParts, dateRange, platformName, plural, timeAgo, tripTiming } from "../../lib/format";
import { useSession } from "../../lib/supabase";

const SAMPLE = [
  { id: "1", name: "Namlı Gurme", category: "restaurant", address: "Karaköy, Istanbul", city: null, country: null, latitude: 41.0227, longitude: 28.9771 },
  { id: "2", name: "Galata Tower", category: "viewpoint", address: "Beyoğlu, Istanbul", city: null, country: null, latitude: 41.0256, longitude: 28.9742 },
  { id: "3", name: "Karaköy Güllüoğlu", category: "cafe", address: "Karaköy, Istanbul", city: null, country: null, latitude: 41.0222, longitude: 28.9772 },
  { id: "4", name: "Salt Galata", category: "museum", address: "Bankalar Cd., Istanbul", city: null, country: null, latitude: 41.0237, longitude: 28.9737 },
];

function Welcome() {
  return (
    <Screen>
      <View style={{ gap: 10 }}>
        <T size="display" weight="semibold">Saw a place online?</T>
        <T size="display" weight="semibold" tone="accent">Put it on your map.</T>
        <T tone="muted">Share a reel, a video or a friend’s list to TripOS. It picks out the places, shows you why it thinks so, checks each one on the map and keeps the ones you confirm.</T>
      </View>
      <View style={{ gap: 8 }}>
        <Button label="Create an account" icon="arrow-right" size="lg" block onPress={() => router.push({ pathname: "/profile", params: { mode: "signup" } })} />
        <Button label="Sign in" variant="secondary" size="lg" block onPress={() => router.push("/profile")} />
      </View>
      <Card style={{ padding: 0, overflow: "hidden" }}>
        <PlaceMap places={SAMPLE} height={200} />
        <View style={{ padding: 12, gap: 4 }}>
          <T size="label" tone="muted">Example: a TikTok about Karaköy · 4 places</T>
          {SAMPLE.map((p) => (
            <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 }}>
              <CategoryIcon category={p.category} />
              <View style={{ flex: 1 }}><T weight="medium">{p.name}</T><T size="label" tone="muted">{p.address}</T></View>
            </View>
          ))}
        </View>
      </Card>
      {[
        ["share-2", "Share from any app", "Tap Share in TikTok, Instagram, YouTube or your browser and pick TripOS, or paste a link."],
        ["check-square", "Check what it found", "Every place comes with the words that point to it and how sure TripOS is. You confirm or correct."],
        ["map", "Plan the days", "Group places into collections, then drop them into trip days and get directions in order."],
      ].map(([icon, title, body]) => (
        <View key={title} style={{ flexDirection: "row", gap: 12 }}>
          <IconTile icon={icon as "map"} />
          <View style={{ flex: 1 }}><T weight="semibold">{title}</T><T tone="muted">{body}</T></View>
        </View>
      ))}
    </Screen>
  );
}

const statusPill: Record<Analysis["status"], [string, PillTone]> = {
  received: ["Queued", "plain"], resolving: ["Reading", "accent"], extracting: ["Finding places", "accent"], matching: ["Checking map", "accent"],
  completed: ["Done", "positive"], partial: ["Done", "positive"], needs_input: ["Needs a caption", "caution"], failed: ["Failed", "negative"],
};
const hello = () => { const h = new Date().getHours(); return h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };

const FIND_W = 168;
const platformIcon: Record<string, IconName> = { tiktok: "music", instagram: "instagram", youtube: "youtube", web: "globe" };

/** A recent share as a card: the post's cover picture, its title, and where the analysis stands. */
function FindCard({ a }: { a: HomeData["analyses"][number] }) {
  const c = usePalette();
  const g = useGradients();
  const [broken, setBroken] = useState(false);
  const [label, tone] = statusPill[a.status] ?? ["", "plain"];
  const done = a.status === "completed" || a.status === "partial";
  const title = a.title || a.url?.replace(/^https?:\/\/(www\.)?/, "") || "Shared text";
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={() => router.push(`/analysis/${a.id}`)}
      style={({ pressed }) => ({ width: FIND_W, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, overflow: "hidden", ...fill(g.surface),
        transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      <View style={{ height: 200, backgroundColor: c.surfaceMuted, alignItems: "center", justifyContent: "center", ...fill(g.accentSoft) }}>
        {a.image && !broken
          ? <Image source={{ uri: a.image }} onError={() => setBroken(true)} resizeMode="cover" style={{ position: "absolute", inset: 0 }} />
          : <Feather name={platformIcon[a.platform] ?? "link-2"} size={26} color={c.textFaint} />}
        <View style={{ position: "absolute", left: 8, top: 8 }}>
          {done ? <Pill label={plural(a.placeCount, "place")} tone="accent" /> : <Pill label={label} tone={tone} />}
        </View>
      </View>
      <View style={{ padding: 10, gap: 2 }}>
        <T size="label" weight="medium" lines={2} style={{ minHeight: 36 }}>{title}</T>
        <T size="caption" tone="muted" lines={1}>{`${a.platform !== "other" ? `${platformName[a.platform] ?? a.platform} · ` : ""}${timeAgo(a.requestedAt)}`}</T>
      </View>
    </Pressable>
  );
}

/** For someone who hasn't shared anything yet: the three steps from a post to a saved place. */
function ShareGuide() {
  const c = usePalette();
  const steps: [IconName, string, string][] = [
    ["share", "Tap Share on a post", "In TikTok, Instagram, YouTube or your browser."],
    ["send", "Pick TripOS", "Not in the list? Tap More and add it to your favourites."],
    ["check-circle", "Keep the places you want", "Check what TripOS found, then save them or add them to a trip."],
  ];
  return (
    <Card>
      <T size="title" weight="semibold">How to add places</T>
      {steps.map(([icon, title, body], i) => (
        <View key={title} style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
          <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c.accent, alignItems: "center", justifyContent: "center" }}>
            <T size="label" weight="semibold" style={{ color: "#FFFFFF" }}>{i + 1}</T>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Feather name={icon} size={14} color={c.accent} />
              <T weight="semibold">{title}</T>
            </View>
            <T size="label" tone="muted">{body}</T>
          </View>
        </View>
      ))}
      <T size="label" tone="muted">Or paste a link in the box above.</T>
    </Card>
  );
}

/** The next trip, large, with how long until it starts: the step from saved places to travel. */
function NextTrip({ t }: { t: Trip }) {
  const g = useGradients();
  const timing = tripTiming(t.startsOn, t.endsOn);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Open ${t.title}`} onPress={() => router.push(`/trip/${t.id}`)}
      style={({ pressed }) => ({ borderRadius: radius.lg, padding: space.md, gap: 6, overflow: "hidden", backgroundColor: "#F0531C", ...fill(g.hero),
        boxShadow: "0px 8px 20px rgba(240, 83, 28, 0.25)", transform: [{ scale: pressed ? 0.98 : 1 }] })}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Feather name={timing.state === "now" ? "navigation" : "calendar"} size={14} color="rgba(255,255,255,0.9)" />
        <T size="label" weight="medium" style={{ color: "rgba(255,255,255,0.9)" }}>{timing.state === "undated" ? "Your next trip" : timing.label}</T>
      </View>
      <T size="title" weight="semibold" style={{ color: "#FFFFFF" }} lines={2}>{t.title}</T>
      <T size="label" style={{ color: "rgba(255,255,255,0.85)" }}>
        {[t.startsOn ? dateRange(t.startsOn, t.endsOn) : null, plural(t.placeCount, "place")].filter(Boolean).join(" · ")}
      </T>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 }}>
        <T size="label" weight="semibold" style={{ color: "#FFFFFF" }}>{t.placeCount ? "Open the plan" : "Add places"}</T>
        <Feather name="arrow-right" size={14} color="#FFFFFF" />
      </View>
    </Pressable>
  );
}

function Dashboard() {
  const qc = useQueryClient();
  const home = useQuery({ queryKey: ["home"], queryFn: () => api<HomeData>("/home") });
  const collections = useQuery({ queryKey: ["collections"], queryFn: () => api<{ items: Collection[] }>("/collections") });
  const trips = useQuery({ queryKey: ["trips"], queryFn: () => api<{ items: Trip[] }>("/trips") });
  const upcoming = trips.data?.items.filter((t) => tripTiming(t.startsOn, t.endsOn).state !== "past").slice(0, 4) ?? [];
  const analyses = home.data?.analyses ?? [];
  const refresh = () => { void qc.invalidateQueries(); };
  return (
    <Screen title={hello()} onRefresh={refresh} refreshing={home.isRefetching}
      meta={`${home.data?.placeCount ?? "–"} places · ${collections.data?.items.length ?? "–"} collections · ${trips.data?.items.length ?? "–"} trips`}>
      <Composer examples={home.data?.analyses.length === 0} />
      <View style={{ gap: 10 }}>
        <SectionHead title="Recent finds" />
        {!!home.error && <ErrorState error={home.error} onRetry={() => void home.refetch()} />}
        {home.isPending && <LoadingState />}
        {home.data && !analyses.length && <ShareGuide />}
        {!!analyses.length && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.lg }}
            contentContainerStyle={{ paddingHorizontal: space.lg, gap: 10 }} decelerationRate="fast" snapToInterval={FIND_W + 10}>
            {analyses.map((a) => <FindCard key={a.id} a={a} />)}
          </ScrollView>
        )}
      </View>
      <View style={{ gap: 10 }}>
        <SectionHead title="Trips" action={upcoming.length ? "All" : "Plan one"} onAction={() => router.push("/trips")} />
        {!!upcoming.length && <NextTrip t={upcoming[0]!} />}
        {trips.isPending ? <LoadingState /> : upcoming.length > 1 && (
          <List>
            {upcoming.slice(1).map((t, i, rest) => {
              const p = t.startsOn ? dateParts(t.startsOn) : null;
              const timing = tripTiming(t.startsOn, t.endsOn);
              return <Row key={t.id} last={i === rest.length - 1} onPress={() => router.push(`/trip/${t.id}`)} title={t.title}
                detail={timing.state === "undated" ? plural(t.placeCount, "place") : `${timing.label} · ${dateRange(t.startsOn, t.endsOn)}`}
                leading={<DateBox month={p?.month} day={p?.day} />} />;
            })}
          </List>
        )}
      </View>
      <View style={{ gap: 10 }}>
        <SectionHead title="Collections" action={collections.data?.items.length ? "All" : "Start one"} onAction={() => router.push("/collections")} />
        {collections.isPending ? <LoadingState /> : !!collections.data?.items.length && (
          <List>
            {collections.data.items.slice(0, 5).map((col, i, all) => (
              <Row key={col.id} last={i === all.length - 1} onPress={() => router.push(`/collection/${col.id}`)} title={col.title}
                leading={<IconTile icon="bookmark" />} trailing={<T size="label" tone="muted">{col.placeCount}</T>} />
            ))}
          </List>
        )}
      </View>
    </Screen>
  );
}

export default function Home() {
  const session = useSession();
  if (session === undefined) return <Screen><LoadingState /></Screen>;
  return session ? <Dashboard /> : <Welcome />;
}
