import { useEffect, useRef, useState } from "react";
import { FlatList, Linking, Pressable, Share, Text, View, useWindowDimensions, type ViewToken } from "react-native";
import { Feather } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { radius, space } from "@tripos/design-system";
import { api } from "../lib/api";
import { categoryLabel, mapsPlaceUrl, plural, timeAgo } from "../lib/format";
import { colorOf, inviteUrl, openMap, pinColor, useCurrentMap, useSharedMap, useSharedMaps, type MapMember, type MapPin, type SharedMap, type SharedMapSummary } from "../lib/shared-maps";
import { useSession } from "../lib/supabase";
import { AddSheet } from "./add-sheet";
import { PlaceMap } from "./place-map";
import {
  Button, Card, CategoryIcon, EmptyState, ErrorNote, ErrorState, Field, IconTile, List, LoadingState, Row, Screen, Sheet, T, TextField, fill, font, toast, useGradients, usePalette,
} from "./ui";

/** A first guess at the name the other person will see; the person can change it. Never the email address. */
export function useMyName() {
  const meta = useSession()?.user.user_metadata as { given_name?: string; full_name?: string; name?: string } | undefined;
  return (meta?.given_name || meta?.full_name || meta?.name || "").trim().split(/\s+/)[0]?.slice(0, 40) ?? "";
}

export function Avatar({ m, size = 32 }: { m: Pick<MapMember, "name" | "me">; size?: number }) {
  const c = usePalette();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, marginLeft: -6, borderWidth: 2, borderColor: c.surface, backgroundColor: m.me ? pinColor.me : pinColor.other, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: "#FFFFFF", fontFamily: font.semibold, fontSize: size * 0.42 }}>{m.name.slice(0, 1).toLocaleUpperCase("tr")}</Text>
    </View>
  );
}

const refreshMaps = (qc: ReturnType<typeof useQueryClient>) => { for (const k of ["maps", "map"]) void qc.invalidateQueries({ queryKey: [k] }); };

/** Names the map and the person on it. Used for the first map and for another one. */
function CreateForm({ onDone }: { onDone: (id: string) => void }) {
  const qc = useQueryClient();
  const guess = useMyName();
  const [name, setName] = useState<string | null>(null);
  const [title, setTitle] = useState("Bizim harita");
  const mine = name ?? guess;
  const create = useMutation({
    mutationFn: () => api<{ id: string }>("/maps", "POST", { title: title.trim(), name: mine.trim() }),
    onSuccess: async ({ id }) => { openMap(id); await qc.invalidateQueries({ queryKey: ["maps"] }); onDone(id); },
  });
  return (
    <>
      <Field label="Haritanın adı"><TextField value={title} onChangeText={setTitle} maxLength={80} accessibilityLabel="Haritanın adı" /></Field>
      <Field label="Haritada görünecek adın"><TextField value={mine} onChangeText={setName} maxLength={40} placeholder="Adın" accessibilityLabel="Haritada görünecek adın" autoCapitalize="words" /></Field>
      <Button label="Haritayı oluştur" size="lg" block busy={create.isPending} disabled={!title.trim() || !mine.trim() || create.isPending} onPress={() => create.mutate()} />
      <ErrorNote error={create.error} />
    </>
  );
}

/** Home before there is a map: what it is for, and the two fields that make one. */
function Start() {
  return (
    <Screen title="Ortak haritanı aç">
      <T tone="muted" style={{ marginTop: -8 }}>Birbirinize attığınız mekân videoları mesajlarda kaybolmasın. Videoyu TripOS’a paylaş, yeri ikinizin haritasına düşsün.</T>
      <Card style={{ gap: 14 }}><CreateForm onDone={() => undefined} /></Card>
      <T size="label" tone="muted">Haritayı oluşturunca arkadaşına göndereceğin davet linki çıkar. O, yalnızca bu haritaya eklediğin yerleri görür.</T>
    </Screen>
  );
}

function InviteSheet({ map, onClose }: { map: SharedMap; onClose: () => void }) {
  const qc = useQueryClient();
  const c = usePalette();
  const key = ["map", map.id];
  const set = useMutation({
    mutationFn: (enabled: boolean) => api<{ token: string | null }>(`/maps/${map.id}/invite`, "PUT", { enabled }),
    onSuccess: ({ token }) => { qc.setQueryData<SharedMap>(key, (m) => m && { ...m, invite: token }); },
  });
  const { mutate } = set;
  // Opening the sheet makes the link, unless one is open already or the person has just cancelled it here.
  const asked = useRef(false);
  useEffect(() => { if (!map.invite && !asked.current) { asked.current = true; mutate(true); } }, [map.invite, mutate]);
  const url = map.invite ? inviteUrl(map.invite) : "";
  return (
    <Sheet title="Kimi çağırıyorsun?" onClose={onClose}>
      <T tone="muted">Linki açan kişi bu haritayı görür ve yer ekler. Öbür yerlerini, notlarını ve koleksiyonlarını göremez.</T>
      {url ? (
        <>
          <View style={{ borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, padding: 12 }}><T size="label" selectable lines={2}>{url}</T></View>
          <Button label="WhatsApp’tan ya da mesajla gönder" icon="send" size="lg" block
            onPress={() => { void Share.share({ message: `Birbirimize attığımız mekânlar için ortak harita açtım, buradan katıl: ${url}` }).catch(() => undefined); }} />
          <Button label="Linki kopyala" icon="copy" variant="secondary" size="lg" block onPress={() => { void Clipboard.setStringAsync(url).then(() => toast("Link kopyalandı")); }} />
          <T size="label" tone="muted" style={{ textAlign: "center" }}>Link tek kişilik ve 14 gün açık kalır.</T>
          <Button label="Daveti iptal et" variant="ghost" block disabled={set.isPending} onPress={() => set.mutate(false)} />
        </>
      ) : set.isPending ? <LoadingState /> : (
        <>
          {!set.error && <T>Davet iptal edildi, eski link artık çalışmaz.</T>}
          <Button label="Yeni link yap" icon="link" variant="secondary" size="lg" block onPress={() => set.mutate(true)} />
        </>
      )}
      <ErrorNote error={set.error} />
    </Sheet>
  );
}

type Confirm = "leave" | { remove: MapMember };

/** The people on the map, its name, the person's other maps, and the ways out. */
function MapSheet({ map, maps, onInvite, onClose }: { map: SharedMap; maps: SharedMapSummary[]; onInvite: () => void; onClose: () => void }) {
  const qc = useQueryClient();
  const c = usePalette();
  const [title, setTitle] = useState(map.title);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [making, setMaking] = useState(false);
  const act = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn(), onSuccess: () => refreshMaps(qc) });
  const others = maps.filter((m) => m.id !== map.id);
  const other = map.members.find((m) => !m.me);
  if (making) return <Sheet title="Yeni harita" onClose={onClose}><CreateForm onDone={onClose} /></Sheet>;
  if (confirm) {
    const leaving = confirm === "leave";
    return (
      <Sheet title={leaving ? "Haritadan ayrılıyor musun?" : `${confirm.remove.name} çıkarılsın mı?`} onClose={onClose}>
        <T tone="muted">
          {!leaving ? "Haritayı artık göremez. Eklediği yerler haritada kalır."
            : other ? `Haritayı artık göremezsin. Eklediğin yerler ${other.name} için haritada kalır.`
              : "Haritada senden başka kimse yok, ayrılınca harita silinir. Kendi yerlerin Yerlerim’de kalır."}
        </T>
        <Button label={leaving ? (other ? "Ayrıl" : "Ayrıl ve haritayı sil") : "Çıkar"} variant="danger" size="lg" block disabled={act.isPending} busy={act.isPending}
          onPress={() => act.mutate(() => api(`/maps/${map.id}/leave`, "POST", { memberId: leaving ? null : confirm.remove.id }),
            { onSuccess: () => { toast(leaving ? "Haritadan ayrıldın" : `${confirm.remove.name} çıkarıldı`); onClose(); } })} />
        <Button label="Vazgeç" variant="ghost" onPress={() => setConfirm(null)} />
        <ErrorNote error={act.error} />
      </Sheet>
    );
  }
  return (
    <Sheet title={map.title} onClose={onClose}>
      <List>
        {map.members.map((m, i) => (
          <Row key={m.id} last={i === map.members.length - 1} title={m.me ? `${m.name} (sen)` : m.name} leading={<Avatar m={m} size={34} />}
            detail={plural(map.places.filter((p) => p.addedBy === m.id).length, "yer ekledi")}
            trailing={map.owner && !m.me ? <Button label="Çıkar" accessibilityLabel={`${m.name} haritadan çıkar`} size="sm" variant="secondary" onPress={() => setConfirm({ remove: m })} /> : undefined} />
        ))}
      </List>
      {map.owner && !other && <Button label={map.invite ? "Davet linkini aç" : "Arkadaşını çağır"} icon="user-plus" block size="lg" onPress={onInvite} />}
      <Field label="Haritanın adı">
        <View style={{ flexDirection: "row", gap: 8 }}>
          <TextField style={{ flex: 1 }} value={title} onChangeText={setTitle} maxLength={80} accessibilityLabel="Haritanın adı" />
          <Button label="Kaydet" accessibilityLabel="Haritanın adını kaydet" variant="secondary" disabled={!title.trim() || title.trim() === map.title || act.isPending}
            onPress={() => act.mutate(() => api(`/maps/${map.id}`, "PATCH", { title: title.trim() }), { onSuccess: () => toast("Haritanın adı değişti") })} />
        </View>
      </Field>
      <ErrorNote error={act.error} />
      {!!others.length && (
        <View style={{ gap: 8 }}>
          <T size="label" weight="medium">Öbür haritaların</T>
          <List>
            {others.map((m, i) => (
              <Row key={m.id} last={i === others.length - 1} title={m.title} leading={<IconTile icon="map" />} trailing={<Feather name="chevron-right" size={16} color={c.textFaint} />}
                detail={[m.members.filter((x) => !x.me).map((x) => x.name).join(", "), plural(m.placeCount, "yer")].filter(Boolean).join(" · ")} onPress={() => { openMap(m.id); onClose(); }} />
            ))}
          </List>
        </View>
      )}
      <Button label="Başka biriyle yeni harita" icon="plus" variant="ghost" onPress={() => setMaking(true)} />
      <Button label="Haritadan ayrıl" icon="log-out" variant="ghost" onPress={() => setConfirm("leave")} />
    </Sheet>
  );
}

function PinSheet({ map, pin, onClose }: { map: SharedMap; pin: MapPin; onClose: () => void }) {
  const qc = useQueryClient();
  const [removing, setRemoving] = useState(false);
  const who = (id: string | null) => { const m = map.members.find((x) => x.id === id); return !m ? "Ayrılan kişi" : m.me ? "Sen" : m.name; };
  const path = `/maps/${map.id}/places/${pin.id}`;
  const act = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn(), onSuccess: () => { refreshMaps(qc); onClose(); } });
  return (
    <Sheet title={pin.name} onClose={onClose}>
      <T tone="muted">{[categoryLabel[pin.category] ?? "Yer", pin.address ?? pin.city].filter(Boolean).join(" · ")}</T>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colorOf(map.members.find((m) => m.id === pin.addedBy)) }} />
        <T size="label">{`${who(pin.addedBy)} ekledi · ${timeAgo(pin.addedAt)}`}</T>
      </View>
      {!!pin.visitedAt && <T size="label" tone="positive">{`Gidildi · ${who(pin.visitedBy)} işaretledi`}</T>}
      {removing ? (
        <>
          <T>Bu yer ikinizin haritasından da kalkar.</T>
          <Button label="Haritadan çıkar" variant="danger" size="lg" block busy={act.isPending} onPress={() => act.mutate(() => api(path, "DELETE"))} />
          <Button label="Vazgeç" variant="ghost" onPress={() => setRemoving(false)} />
        </>
      ) : (
        <>
          {!!pin.sourceUrl && /^https:\/\//.test(pin.sourceUrl) && <Button label="Videoyu aç" icon="play" size="lg" block onPress={() => { void Linking.openURL(pin.sourceUrl!); }} />}
          <Button label="Yol tarifi" icon="navigation" variant="secondary" size="lg" block onPress={() => { void Linking.openURL(mapsPlaceUrl(pin)); }} />
          <Button label={pin.visitedAt ? "Gidildi işaretini kaldır" : "Gittik"} icon={pin.visitedAt ? "rotate-ccw" : "check"} variant="secondary" size="lg" block disabled={act.isPending}
            onPress={() => act.mutate(() => api(path, "PATCH", { visited: !pin.visitedAt }))} />
          <Button label="Haritadan çıkar" icon="trash-2" variant="ghost" onPress={() => setRemoving(true)} />
        </>
      )}
      <ErrorNote error={act.error} />
    </Sheet>
  );
}

const STRIP_H = 96;

function PinCard({ map, pin, width, focused, onPress }: { map: SharedMap; pin: MapPin; width: number; focused: boolean; onPress: () => void }) {
  const c = usePalette();
  const g = useGradients();
  const by = map.members.find((m) => m.id === pin.addedBy);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${pin.name}, ayrıntılar`} onPress={onPress}
      style={({ pressed }) => ({ width, height: STRIP_H - 6, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1,
        borderColor: focused ? c.accent : c.border, ...fill(g.surface), boxShadow: "0px 3px 10px rgba(0,0,0,0.12)", transform: [{ scale: pressed ? 0.98 : 1 }] })}>
      <CategoryIcon category={pin.category} large />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T weight="semibold" lines={1}>{pin.name}</T>
        <T size="label" tone="muted" lines={1}>{[categoryLabel[pin.category] ?? "Yer", pin.city].filter(Boolean).join(" · ")}</T>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colorOf(by) }} />
          <T size="label" tone="muted" lines={1}>{`${!by ? "Ayrılan kişi" : by.me ? "Sen" : by.name} ekledi${pin.visitedAt ? " · Gidildi" : ""}`}</T>
        </View>
      </View>
      <Feather name={pin.sourceUrl ? "play-circle" : "chevron-right"} size={20} color={pin.sourceUrl ? c.accent : c.textFaint} />
    </Pressable>
  );
}

function MapView({ current, maps }: { current: SharedMapSummary; maps: SharedMapSummary[] }) {
  const c = usePalette();
  const qc = useQueryClient();
  const { width } = useWindowDimensions();
  const q = useSharedMap(current.id);
  const [sheet, setSheet] = useState<"add" | "invite" | "people" | null>(null);
  const [openPin, setOpenPin] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const strip = useRef<FlatList<MapPin>>(null);
  // While a sheet is open its keyboard shrinks the window, and the map behind would redraw at every height on the way.
  // It keeps the height it had instead.
  const [mapH, setMapH] = useState(0);
  const onViewable = useRef(({ viewableItems }: { viewableItems: ViewToken<MapPin>[] }) => {
    const first = viewableItems.find((v) => v.isViewable)?.item;
    if (first) setFocus(first.id);
  }).current;
  // Removed from the map, or it was deleted: the list knows which ones are left.
  const lost = (q.error as { status?: number } | null)?.status === 404;
  useEffect(() => { if (lost) void qc.invalidateQueries({ queryKey: ["maps"] }); }, [lost, qc]);
  if (q.isPending) return <Screen title={current.title}><LoadingState /></Screen>;
  if (!q.data || lost) return <Screen title={current.title}><ErrorState error={q.error} onRetry={() => { void qc.invalidateQueries({ queryKey: ["maps"] }); void q.refetch(); }} /></Screen>;
  const map = q.data;
  const alone = map.members.length < 2;
  const been = map.places.filter((p) => p.visitedAt).length;
  const cardW = Math.min(width - space.lg * 2 - 28, 360), step = cardW + space.sm;
  const pins = map.places.map((p) => ({ ...p, color: colorOf(map.members.find((m) => m.id === p.addedBy)), hollow: !!p.visitedAt }));
  const pin = map.places.find((p) => p.id === openPin);
  const covered = !!sheet || !!pin;
  const select = (id: string) => { setFocus(id); const i = map.places.findIndex((p) => p.id === id); if (i >= 0) strip.current?.scrollToOffset({ offset: i * step, animated: true }); };
  return (
    <Screen pad={false} scroll={false}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${map.title}, haritadaki kişiler`} onPress={() => setSheet("people")}
        style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: space.lg, paddingBottom: space.md }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size="display" weight="semibold" lines={1}>{map.title}</T>
          <T size="label" tone="muted">{map.places.length ? `${plural(map.places.length, "yer")}${been ? ` · ${been} tanesine gidildi` : ""}` : "Henüz yer yok"}</T>
        </View>
        <View style={{ flexDirection: "row", paddingLeft: 6 }}>{map.members.map((m) => <Avatar key={m.id} m={m} size={36} />)}</View>
        <Feather name="chevron-down" size={18} color={c.textMuted} />
      </Pressable>
      {alone && map.owner && (
        <View style={{ paddingHorizontal: space.lg, paddingBottom: space.md }}>
          <Button label={map.invite ? "Davet bekliyor, linki yeniden gönder" : "Arkadaşını haritaya çağır"} icon="user-plus" variant={map.places.length ? "secondary" : "primary"} block onPress={() => setSheet("invite")} />
        </View>
      )}
      <View style={covered && mapH ? { height: mapH } : { flex: 1 }} onLayout={(e) => { if (!covered) setMapH(e.nativeEvent.layout.height); }}>
        {map.places.length ? (
          <PlaceMap places={pins} focus={focus} onSelect={select} popups={false} height="100%" style={{ borderRadius: 0, borderWidth: 0, borderTopWidth: 1 }} />
        ) : (
          <View style={{ padding: space.lg }}>
            <EmptyState icon="share-2" title="İlk yeri ekle" body="TikTok ya da Instagram’da bir mekân videosunda Paylaş’a dokun, TripOS’u seç. Yer buraya düşer." />
          </View>
        )}
        <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: space.md, gap: space.md }}>
          <View pointerEvents="box-none" style={{ flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: space.lg }}><Button label="Yer ekle" icon="plus" size="lg" onPress={() => setSheet("add")} /></View>
          {!!map.places.length && (
            <FlatList ref={strip} data={map.places} keyExtractor={(p) => p.id} horizontal showsHorizontalScrollIndicator={false} extraData={[focus, map]}
              style={{ flexGrow: 0, height: STRIP_H }} contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.sm }}
              snapToInterval={step} decelerationRate="fast" getItemLayout={(_d, i) => ({ length: step, offset: step * i, index: i })}
              onViewableItemsChanged={onViewable} viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
              renderItem={({ item }) => <PinCard map={map} pin={item} width={cardW} focused={focus === item.id} onPress={() => { setFocus(item.id); setOpenPin(item.id); }} />} />
          )}
        </View>
      </View>
      {sheet === "add" && <AddSheet map={current} onClose={() => setSheet(null)} />}
      {sheet === "invite" && <InviteSheet map={map} onClose={() => setSheet(null)} />}
      {sheet === "people" && <MapSheet map={map} maps={maps} onInvite={() => setSheet("invite")} onClose={() => setSheet(null)} />}
      {pin && <PinSheet map={map} pin={pin} onClose={() => setOpenPin(null)} />}
    </Screen>
  );
}

/** Home of the simple app: the shared map, or the way to start one. */
export function SharedHome() {
  const q = useSharedMaps();
  const current = useCurrentMap(q.data?.items);
  if (q.isPending) return <Screen><LoadingState /></Screen>;
  if (!q.data) return <Screen title="Ortak harita"><ErrorState error={q.error} onRetry={() => void q.refetch()} /></Screen>;
  return current ? <MapView key={current.id} current={current} maps={q.data.items} /> : <Start />;
}
