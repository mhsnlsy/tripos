import { useEffect, useState } from "react";
import { Image, Pressable, ScrollView, Text, View } from "react-native";
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { radius, space } from "@tripos/design-system";
import { Composer } from "../../components/composer";
import { PlaceMap } from "../../components/place-map";
import { TodayCard } from "../../components/today-card";
import { SharedHome } from "../../components/shared-map";
import { WeekendCard } from "../../components/weekend-card";
import {
  Button, Card, CategoryIcon, ErrorState, IconTile, List, Row, LoadingState, Pill, Screen, SectionHead, T, usePalette, type IconName, type PillTone,
  fill, font, useGradients,
} from "../../components/ui";
import { api, type Analysis, type HomeData, type Place, type Trip, type TripDetail } from "../../lib/api";
import { dateRange, platformName, plural, timeAgo, todayIso, tripTiming } from "../../lib/format";
import { simpleHome } from "../../lib/features";
import { todayOf } from "../../lib/today";
import { canRemind, setReminders, useReminderSettings } from "../../lib/reminders";
import { adoptVisits, useVisits } from "../../lib/visits";
import { useSession } from "../../lib/supabase";

const SAMPLE = [
  { id: "1", name: "Namlı Gurme", category: "restaurant", address: "Karaköy, Istanbul", city: null, country: null, latitude: 41.0227, longitude: 28.9771 },
  { id: "2", name: "Galata Tower", category: "viewpoint", address: "Beyoğlu, Istanbul", city: null, country: null, latitude: 41.0256, longitude: 28.9742 },
  { id: "3", name: "Karaköy Güllüoğlu", category: "cafe", address: "Karaköy, Istanbul", city: null, country: null, latitude: 41.0222, longitude: 28.9772 },
  { id: "4", name: "Salt Galata", category: "museum", address: "Bankalar Cd., Istanbul", city: null, country: null, latitude: 41.0237, longitude: 28.9737 },
];

/** What TripOS is for, in one line, and the three steps of the one way through it. Shown at the top of Home. */
function HowItWorks({ compact }: { compact?: boolean }) {
  const g = useGradients();
  const steps: [IconName, string, string][] = simpleHome ? [
    ["user-plus", "Arkadaşını çağır", "Haritanı oluştur, davet linkini gönder."],
    ["share", "Videoyu paylaş", "TikTok ya da Instagram'da Paylaş'a dokun, TripOS'u seç."],
    ["map", "İkiniz de görün", "Kim ekledi, hangi videoda vardı, gittiniz mi: hepsi haritada."],
  ] : [
    ["share", "Paylaş", "TikTok, Instagram ya da YouTube'da Paylaş'a dokun, TripOS'u seç."],
    ["check-circle", "Yerleri seç", "TripOS videodaki yerleri bulur, istediklerini kaydedersin."],
    ["map", "Geziye çevir", "Kaydettiklerini bir geziye ekle, günlere bölünmüş rota hazır."],
  ];
  return (
    <View style={{ borderRadius: radius.lg, padding: compact ? 12 : space.md, gap: compact ? 8 : 12, backgroundColor: "#F0531C", ...fill(g.hero), boxShadow: "0px 8px 24px rgba(240, 83, 28, 0.25)" }}>
      <T size={compact ? "body" : "title"} weight="semibold" style={{ color: "#FFFFFF" }}>{simpleHome ? "Nasıl çalışır" : "Gördüğün yerleri geziye çevir"}</T>
      {compact ? (
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
          {steps.map(([icon, title], i) => (
            <View key={title} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              {i > 0 && <Feather name="chevron-right" size={14} color="rgba(255,255,255,0.8)" />}
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.18)" }}>
                <Feather name={icon} size={13} color="#FFFFFF" />
                <T size="label" weight="semibold" style={{ color: "#FFFFFF" }}>{title}</T>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          {steps.map(([icon, title, body], i) => (
            <View key={title} style={{ flexDirection: "row", gap: 10, padding: 10, borderRadius: radius.md, backgroundColor: "rgba(255,255,255,0.16)" }}>
              <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" }}>
                <Text style={{ color: "#F0531C", fontFamily: font.semibold, fontSize: 13 }}>{i + 1}</Text>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <T weight="semibold" style={{ color: "#FFFFFF" }}>{title}</T>
                  <Feather name={icon} size={14} color="#FFFFFF" />
                </View>
                <T size="label" style={{ color: "rgba(255,255,255,0.92)" }}>{body}</T>
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function Welcome() {
  return (
    <Screen>
      <View style={{ gap: 6 }}>
        <T size="label" weight="semibold" tone="accent">TripOS</T>
        <T size="display" weight="semibold">{simpleHome ? "Attığınız yerler tek haritada." : "Videoda gördün, gezine ekle."}</T>
        <T tone="muted">{simpleHome ? "Arkadaşınla birbirinize attığınız mekân videolarını TripOS'a paylaşın. İçindeki yerler ikinizin ortak haritasına düşsün."
          : "Bir videoyu ya da gönderiyi TripOS'a paylaş. İçindeki yerleri bulur, haritada doğrular, sen de istediklerini gezine eklersin."}</T>
      </View>
      <View style={{ gap: 8 }}>
        <Button label="Hesap oluştur" icon="arrow-right" size="lg" block onPress={() => router.push({ pathname: "/profile", params: { mode: "signup" } })} />
        <Button label="Giriş yap" variant="secondary" size="lg" block onPress={() => router.push("/profile")} />
      </View>
      <HowItWorks />
      <Card style={{ padding: 0, overflow: "hidden" }}>
        <PlaceMap places={SAMPLE} height={200} />
        <View style={{ padding: 12, gap: 4 }}>
          <T size="label" tone="muted">Örnek: Karaköy hakkında bir TikTok · 4 yer</T>
          {SAMPLE.map((p) => (
            <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 }}>
              <CategoryIcon category={p.category} />
              <View style={{ flex: 1 }}><T weight="medium">{p.name}</T><T size="label" tone="muted">{p.address}</T></View>
            </View>
          ))}
        </View>
      </Card>
    </Screen>
  );
}

const statusPill: Record<Analysis["status"], [string, PillTone]> = {
  received: ["Sırada", "plain"], resolving: ["Okunuyor", "accent"], extracting: ["Yerler aranıyor", "accent"], matching: ["Haritada kontrol", "accent"],
  completed: ["Bitti", "positive"], partial: ["Bitti", "positive"], needs_input: ["Açıklama gerekli", "caution"], failed: ["Olmadı", "negative"],
};

const FIND_W = 168;
const platformIcon: Record<string, IconName> = { tiktok: "music", instagram: "instagram", youtube: "youtube", web: "globe" };

/** A recent share as a card: the post's cover picture, its title, and where the analysis stands. */
function FindCard({ a }: { a: HomeData["analyses"][number] }) {
  const c = usePalette();
  const g = useGradients();
  const [broken, setBroken] = useState(false);
  const [label, tone] = statusPill[a.status] ?? ["", "plain"];
  const done = a.status === "completed" || a.status === "partial";
  const title = a.title || a.url?.replace(/^https?:\/\/(www\.)?/, "") || "Paylaşılan metin";
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={() => router.push(`/analysis/${a.id}`)}
      style={({ pressed }) => ({ width: FIND_W, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, overflow: "hidden", ...fill(g.surface),
        transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      <View style={{ height: 200, backgroundColor: c.surfaceMuted, alignItems: "center", justifyContent: "center", ...fill(g.accentSoft) }}>
        {a.image && !broken
          ? <Image source={{ uri: a.image }} onError={() => setBroken(true)} resizeMode="cover" style={{ position: "absolute", inset: 0 }} />
          : <Feather name={platformIcon[a.platform] ?? "link-2"} size={26} color={c.accent} />}
        <View style={{ position: "absolute", left: 8, top: 8 }}>
          {done ? <Pill label={plural(a.placeCount, "yer")} tone="accent" /> : <Pill label={label} tone={tone} />}
        </View>
      </View>
      <View style={{ padding: 10, gap: 2 }}>
        <T size="label" weight="medium" lines={2} style={{ minHeight: 36 }}>{title}</T>
        <T size="caption" tone="muted" lines={1}>{`${a.platform !== "other" ? `${platformName[a.platform] ?? a.platform} · ` : ""}${timeAgo(a.requestedAt)}`}</T>
      </View>
    </Pressable>
  );
}

/** The next trip, large, with how long until it starts: the step from saved places to travel. */
function NextTrip({ t }: { t: Trip }) {
  const g = useGradients();
  const timing = tripTiming(t.startsOn, t.endsOn);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${t.title} gezisini aç`} onPress={() => router.push(`/trip/${t.id}`)}
      style={({ pressed }) => ({ borderRadius: radius.lg, padding: space.md, gap: 6, overflow: "hidden", backgroundColor: "#F0531C", ...fill(g.hero),
        boxShadow: "0px 8px 20px rgba(240, 83, 28, 0.25)", transform: [{ scale: pressed ? 0.98 : 1 }] })}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Feather name={timing.state === "now" ? "navigation" : "calendar"} size={14} color="rgba(255,255,255,0.9)" />
        <T size="label" weight="medium" style={{ color: "rgba(255,255,255,0.9)" }}>{timing.state === "undated" ? "Sıradaki gezin" : timing.label}</T>
      </View>
      <T size="title" weight="semibold" style={{ color: "#FFFFFF" }} lines={2}>{t.title}</T>
      <T size="label" style={{ color: "rgba(255,255,255,0.85)" }}>
        {[t.startsOn ? dateRange(t.startsOn, t.endsOn) : null, plural(t.placeCount, "yer")].filter(Boolean).join(" · ")}
      </T>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 }}>
        <T size="label" weight="semibold" style={{ color: "#FFFFFF" }}>{t.placeCount ? "Planı aç" : "Yer ekle"}</T>
        <Feather name="arrow-right" size={14} color="#FFFFFF" />
      </View>
    </Pressable>
  );
}

/** Home follows the one path through the app: share a post, see what was found, then turn it into a trip. */
function Dashboard() {
  const c = usePalette();
  const qc = useQueryClient();
  const home = useQuery({ queryKey: ["home"], queryFn: () => api<HomeData>("/home") });
  const trips = useQuery({ queryKey: ["trips"], queryFn: () => api<{ items: Trip[] }>("/trips") });
  const items = trips.data?.items ?? [];
  // A trip under way comes first; otherwise the next one that hasn't ended.
  const next = items.find((t) => tripTiming(t.startsOn, t.endsOn).state === "now") ?? items.find((t) => tripTiming(t.startsOn, t.endsOn).state !== "past");
  const live = next && tripTiming(next.startsOn, next.endsOn).state === "now" ? next : undefined;
  const detail = useQuery({ queryKey: ["trip", live?.id], queryFn: () => api<TripDetail>(`/trips/${live!.id}`), enabled: !!live });
  const visits = useVisits();
  const today = detail.data ? todayOf(detail.data, todayIso(), visits) : null;
  const reminding = useReminderSettings();
  const placeCount = home.data?.placeCount ?? 0;
  const places = useQuery({ queryKey: ["places"], queryFn: () => api<{ items: Place[] }>("/places"), enabled: reminding.weekend });
  useEffect(() => { if (detail.data) adoptVisits(detail.data.days.flatMap((d) => d.places)); }, [detail.data]);
  const analyses = home.data?.analyses ?? [];
  const fresh = home.data && !analyses.length;
  const refresh = () => { void qc.invalidateQueries(); };
  return (
    <Screen title="TripOS" onRefresh={refresh} refreshing={home.isRefetching}>
      {fresh && <HowItWorks />}
      {live && today && <TodayCard trip={live} today={today} />}
      {!!places.data && <WeekendCard places={places.data.items} />}
      {placeCount > 0 && (
        <List>
          <Row title="İki saatim var" detail="Yakınındaki yerlerden kısa rota" last leading={<IconTile icon="clock" />}
            trailing={<Feather name="chevron-right" size={16} color={c.textFaint} />} onPress={() => router.push("/free-time")} />
        </List>
      )}
      {canRemind && placeCount > 2 && !reminding.asked && !reminding.near && !reminding.weekend && (
        <Card>
          <T weight="semibold">Kaydettiğin yerleri hatırlatayım mı?</T>
          <T tone="muted">Birinin yakınından geçince ya da hafta sonu gelince haber verebilirim.</T>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button label="Seçeneklere bak" size="sm" onPress={() => { setReminders({ asked: true }); router.push("/reminders"); }} />
            <Button label="Şimdi değil" size="sm" variant="ghost" onPress={() => setReminders({ asked: true })} />
          </View>
        </Card>
      )}
      <View style={{ gap: 10 }}>
        <SectionHead title="1. Bir gönderi paylaş" />
        {fresh && <T size="label" tone="muted">Paylaş menüsünden TripOS'u seç ya da bağlantıyı buraya yapıştır.</T>}
        <Composer examples={!!fresh} />
      </View>
      <View style={{ gap: 10 }}>
        <SectionHead title="2. Bulunan yerler" />
        {!!home.error && <ErrorState error={home.error} onRetry={() => void home.refetch()} />}
        {home.isPending && <LoadingState />}
        {fresh && <T tone="muted">Paylaştığın gönderiler burada görünür. Birine dokunup içindeki yerlerden istediklerini kaydedebilirsin.</T>}
        {!!analyses.length && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.lg }}
            contentContainerStyle={{ paddingHorizontal: space.lg, gap: 10 }} decelerationRate="fast" snapToInterval={FIND_W + 10}>
            {analyses.map((a) => <FindCard key={a.id} a={a} />)}
          </ScrollView>
        )}
      </View>
      <View style={{ gap: 10 }}>
        <SectionHead title="3. Gezini planla" action={trips.data?.items.length ? "Tüm geziler" : undefined} onAction={() => router.push("/trips")} />
        {trips.isPending ? <LoadingState /> : next && !(live && today) ? <NextTrip t={next} /> : next ? null : (
          <Card>
            <T tone="muted">Kaydettiğin yerleri bir geziye ekle. TripOS onları günlere böler ve her gün için kısa bir rota çıkarır.</T>
            <Button label="Gezi oluştur" icon="plus" onPress={() => router.push({ pathname: "/trips", params: { new: "1" } })} />
          </Card>
        )}
      </View>
    </Screen>
  );
}

export default function Home() {
  const session = useSession();
  if (session === undefined) return <Screen><LoadingState /></Screen>;
  return !session ? <Welcome /> : simpleHome ? <SharedHome /> : <Dashboard />;
}
