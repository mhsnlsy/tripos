import { useCallback, useEffect, useRef, useState } from "react";
import { Image, Linking, Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { NameSheet, RecommenderLine } from "../../components/friend";
import { carryRecommender, setShareRecommender, usePeople } from "../../lib/people";
import { senderOf } from "../../lib/sender";
import { CollectionPicker } from "../../components/collection-picker";
import { PlaceMap } from "../../components/place-map";
import { PlaceSearch } from "../../components/place-search";
import { TripPicker } from "../../components/trip-picker";
import {
  Button, Card, CategoryIcon, ErrorNote, ErrorState, LoadingState, Notice, Option, Pill, Screen, Segmented, Sheet, SignedIn, T, TextField, toast, usePalette,
} from "../../components/ui";
import { api, type Analysis, type Candidate, type PlaceMatch } from "../../lib/api";
import { homeName, simpleHome } from "../../lib/features";
import { addToMap, openMap, useCurrentMap, useSharedMaps, type SharedMapSummary } from "../../lib/shared-maps";
import { categoryLabel, hostOf, platformName, plural, readableShared } from "../../lib/format";

const confidence = { high: "Kesin", medium: "Büyük ihtimalle", low: "Emin değil" } as const;
const why: Record<string, string> = {
  no_readable_content: "Bu uygulama ya da site gönderiyi okumamıza izin vermedi. Açıklamasını yapıştır ya da gördüğün yerleri yaz.",
  no_places_found: "Gönderi okundu ama bir yer adı geçmiyor. Neresi olduğunu biliyorsan adını aşağıya yaz.",
  extraction_unavailable: "Yer bulma şu an çalışmıyor. Bağlantın kaydedildi, biraz sonra yeniden deneyebilirsin.",
  unexpected: "Bizim tarafta bir sorun çıktı. Bağlantın kaydedildi, yeniden deneyebilirsin.",
};
const WORKING = ["received", "resolving", "extracting", "matching"];
const stepOf: Record<string, number> = { received: 0, resolving: 0, extracting: 1, matching: 2 };

function CandidateCard({ c, match, setMatch, focused, onFocus, refresh, map, only }: {
  /** The shared map a found place goes to (simple app), and whether this is the only place, which the big buttons then cover. */
  map?: SharedMapSummary; only: boolean;
  c: Candidate; match: PlaceMatch | null; setMatch: (m: PlaceMatch) => void; focused: boolean; onFocus: () => void; refresh: () => void;
}) {
  const pal = usePalette();
  const [sheet, setSheet] = useState<"search" | "matches" | "save" | "trip" | null>(null);
  const close = useCallback(() => setSheet(null), []);
  const decide = useMutation({
    mutationFn: async (body: { decision: string; toMap?: SharedMapSummary; [k: string]: unknown }) => {
      const { toMap, ...decision } = body;
      const r = await api<{ placeId?: string }>(`/candidates/${c.id}`, "POST", decision);
      if (toMap && r.placeId) await addToMap(toMap.id, [r.placeId]);
    },
    onError: () => refresh(),
    onSuccess: (_r, body) => {
      setSheet(null); refresh();
      const d = body.decision;
      if (d === "save") toast(body.toMap ? `${c.name} haritada` : `${c.name} kaydedildi`); else if (d === "reject") toast("Yer değil olarak işaretlendi");
    },
  });
  const rejected = c.status === "rejected", saved = c.status === "confirmed";
  const shown = saved && c.place ? c.place : match;
  const where = [shown?.city ?? c.city, shown?.country ?? c.country].filter(Boolean).join(", ");
  return (
    <Card focused={focused} style={{ opacity: rejected ? 0.6 : 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <CategoryIcon category={shown?.category && shown.category !== "other" ? shown.category : c.category} large />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T weight="semibold" onPress={shown ? onFocus : undefined} style={rejected ? { textDecorationLine: "line-through" } : undefined}>{shown?.name ?? c.name}</T>
          <T size="label" tone="muted">{categoryLabel[c.category] ?? "Yer"}{where ? ` · ${where}` : ""}</T>
        </View>
        {saved ? <Pill label="Kaydedildi" tone="positive" /> : !rejected && <Pill label={confidence[c.confidenceLevel]} tone={c.confidenceLevel} />}
      </View>
      {shown ? (
        <View style={{ flexDirection: "row", gap: 6, alignItems: "flex-start" }}>
          <Feather name="map-pin" size={13} color={pal.textMuted} style={{ marginTop: 3 }} />
          <T size="label" tone="muted" style={{ flex: 1 }}>{shown.address ?? "Haritada"}{shown.name !== c.name && !saved ? `  · “${c.name}” adından eşleşti` : ""}</T>
        </View>
      ) : !rejected && <T size="label" tone="muted">Haritada henüz bulunamadı. Kaydetmek için ara.</T>}
      {!saved && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {rejected ? (
            <Button label="Geri al" icon="rotate-ccw" variant="ghost" size="sm" disabled={decide.isPending} onPress={() => decide.mutate({ decision: "restore" })} />
          ) : (
            <>
              {match && simpleHome && only ? null : match && map
                ? <Button label="Haritaya ekle" accessibilityLabel={`${c.name} haritaya ekle`} icon="map" size="sm" disabled={decide.isPending} onPress={() => decide.mutate({ decision: "save", place: match, collectionId: null, toMap: map })} />
                : match ? <Button label="Kaydet" icon="check" size="sm" disabled={decide.isPending} onPress={() => setSheet("save")} />
                : <Button label="Haritada bul" icon="search" size="sm" onPress={() => setSheet("search")} />}
              {match && <Button variant="secondary" size="sm" label={c.matches.length > 1 ? `Bu değil mi? (${c.matches.length})` : "Düzelt"} onPress={() => setSheet(c.matches.length > 1 ? "matches" : "search")} />}
            </>
          )}
        </View>
      )}
      {saved && shown && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {c.place && !simpleHome && <Button label="Geziye ekle" icon="map" size="sm" variant="secondary" onPress={() => setSheet("trip")} />}
        </View>
      )}
      {sheet === "trip" && c.place && <TripPicker placeIds={[c.place.id]} suggestion={c.place.city ?? c.city} onClose={close} />}
      {!sheet && <ErrorNote error={decide.error} />}
      {sheet === "matches" && (
        <Sheet title="Hangisi?" onClose={close}>
          {c.matches.map((m) => (
            <Option key={m.providerPlaceId} title={m.name} detail={m.address} leading={<CategoryIcon category={m.category} />} onPress={() => { setMatch(m); close(); }} />
          ))}
          <Button label="Başka bir şey ara" icon="search" variant="secondary" onPress={() => setSheet("search")} />
          <Button label="Bu bir yer değil" icon="x" variant="ghost" disabled={decide.isPending} onPress={() => { close(); decide.mutate({ decision: "reject" }); }} />
        </Sheet>
      )}
      {sheet === "search" && (
        <Sheet title="Yeri bul" onClose={close}>
          <PlaceSearch initial={[c.name, c.city].filter(Boolean).join(", ")} onPick={(m) => { setMatch(m); close(); }} />
          <Button label="Bu bir yer değil" icon="x" variant="ghost" disabled={decide.isPending} onPress={() => { close(); decide.mutate({ decision: "reject" }); }} />
        </Sheet>
      )}
      {sheet === "save" && match && (
        <CollectionPicker onClose={close} busy={decide.isPending} error={decide.error}
          onPick={(collectionId) => decide.mutate({ decision: "save", place: match, collectionId })} />
      )}
    </Card>
  );
}

function AnalysisView({ id }: { id: string }) {
  const qc = useQueryClient();
  const key = ["analysis", id];
  const q = useQuery({
    queryKey: key,
    queryFn: () => api<Analysis>(`/analyses/${id}/results`),
    refetchInterval: (query) => (["resolving", "extracting", "matching"].includes(query.state.data?.status ?? "") ? 2500 : false),
  });
  const run = useMutation({
    mutationFn: (extraText: string | null) => api<Analysis>(`/analyses/${id}/run`, "POST", { extraText }),
    onSuccess: (data) => { qc.setQueryData(key, data); void qc.invalidateQueries({ queryKey: ["home"] }); },
  });
  const auto = useRef(false);
  const status = q.data?.status;
  const mutate = run.mutate;
  useEffect(() => { if (status === "received" && !auto.current) { auto.current = true; mutate(null); } }, [status, mutate]);
  const [extra, setExtra] = useState("");
  const [chosen, setChosen] = useState<Record<string, PlaceMatch>>({});
  const [focus, setFocus] = useState<string | null>(null);
  const [naming, setNaming] = useState(false);
  const people = usePeople();
  const [bulk, setBulk] = useState(false);
  const [toTrip, setToTrip] = useState(false);
  const [view, setView] = useState<"list" | "map">("list");
  const refresh = useCallback(() => {
    for (const k of [["analysis", id], ["home"], ["collections"], ["collection"], ["places"], ["maps"], ["map"]]) void qc.invalidateQueries({ queryKey: k });
  }, [qc, id]);
  // Words someone wrote rather than a post: they came from a person, so ask whose tip it is. When the message was copied
  // from a chat with its sender's name in it, that name is filled in and can be changed.
  const message = q.data && !q.data.source.url ? q.data.source.text : null;
  const named = people.shares[id];
  const savedIds = q.data?.candidates.flatMap((x) => (x.status === "confirmed" && x.place ? [x.place.id] : [])).join(" ") ?? "";
  useEffect(() => {
    const sender = named === undefined ? senderOf(message) : null;
    if (sender) setShareRecommender(id, sender, []);
  }, [id, message, named]);
  useEffect(() => { if (named && savedIds) carryRecommender(id, savedIds.split(" ")); }, [id, named, savedIds]);
  const matchOf = (c: Candidate) => chosen[c.id] ?? c.matches[0] ?? null;
  const open = q.data?.candidates.filter((c) => c.status === "pending" || c.status === "needs_review") ?? [];
  const ready = open.filter((c) => matchOf(c));
  const maps = useSharedMaps(simpleHome).data?.items;
  const map = useCurrentMap(maps);
  const [which, setWhich] = useState(false);
  const saveAll = useMutation({
    mutationFn: async (collectionId: string | null) => {
      for (const c of ready) await api(`/candidates/${c.id}`, "POST", { decision: "save", place: matchOf(c), collectionId });
    },
    onSuccess: () => { setBulk(false); refresh(); toast(`${ready.length} yer kaydedildi`); },
    onError: () => refresh(),
  });
  // Onto the shared map: whatever isn't saved yet is saved first, then every saved place of this post goes on the map.
  // After a dropped connection, tapping again finishes the rest; a place already on the map isn't added twice.
  const toMap = useMutation({
    mutationFn: async (m: SharedMapSummary) => {
      const ids = (q.data?.candidates ?? []).flatMap((x) => (x.status === "confirmed" && x.place ? [x.place.id] : []));
      for (const c of ready) ids.push((await api<{ placeId: string }>(`/candidates/${c.id}`, "POST", { decision: "save", place: matchOf(c), collectionId: null })).placeId);
      return addToMap(m.id, ids);
    },
    onSuccess: (n, m) => {
      setWhich(false); refresh(); openMap(m.id);
      toast(n ? `${n} yer “${m.title}” haritasında` : "Bunlar zaten haritada");
      router.dismissTo("/");
    },
    onError: () => refresh(),
  });

  if (q.isPending) return <Screen back={homeName}><LoadingState /></Screen>;
  if (q.error) return <Screen back={homeName}><ErrorState error={q.error} onRetry={() => void q.refetch()} /></Screen>;
  const data = q.data;
  const working = run.isPending || WORKING.includes(data.status);
  const live = data.candidates.filter((c) => c.status !== "rejected");
  const savedPlaces = data.candidates.flatMap((c) => (c.status === "confirmed" && c.place ? [c.place] : []));
  const pins = live.flatMap((c) => {
    const p = c.status === "confirmed" && c.place ? c.place : matchOf(c);
    return p && p.latitude !== null ? [{ id: c.id, name: p.name, address: p.address, latitude: p.latitude, longitude: p.longitude }] : [];
  });
  const source = data.source;
  const step = stepOf[data.status] ?? 0;
  return (
    <Screen back={homeName} onRefresh={() => void q.refetch()} refreshing={q.isRefetching}
      meta={`${source.url ? platformName[source.platform] ?? hostOf(source.url) : "Paylaşılan metin"}${source.author ? ` · ${source.author}` : ""}`}
      title={working ? "Yerler aranıyor…" : live.length ? `${plural(live.length, "yer")} bulundu` : "Henüz yer yok"}>
      {source.url
        ? <SourceLink url={source.url} title={source.title || source.url} image={source.image} />
        : !!source.text && <T tone="muted" lines={3}>{readableShared(source.text)}</T>}

      {!simpleHome && !!message && !working && !!live.length && <RecommenderLine name={named ?? ""} ask="Bunları kim önerdi?" onPress={() => setNaming(true)} />}
      {naming && <NameSheet title="Bunları kim önerdi?" initial={named ?? ""} onSave={(n) => setShareRecommender(id, n, savedIds ? savedIds.split(" ") : [])} onClose={() => setNaming(false)} />}

      {working && !run.error && (
        <Card>
          {["Gönderi okunuyor", "Yerler seçiliyor", "Haritada kontrol ediliyor"].map((s, i) => (
            <View key={s} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Feather name={i < step ? "check-circle" : i === step ? "loader" : "circle"} size={16} color={i <= step ? "#F0531C" : "#A3A3A3"} />
              <T weight={i === step ? "medium" : "regular"} tone={i > step ? "faint" : "default"}>{s}</T>
            </View>
          ))}
          <T size="label" tone="muted">Genelde 10 ile 30 saniye sürer. Bu ekrandan çıkabilirsin, {simpleHome ? "sonuç Yer ekle’de" : "sonuç Ana sayfada"} seni bekler.</T>
        </Card>
      )}
      {!!run.error && <View style={{ gap: 8 }}><ErrorNote error={run.error} /><Button label="Yeniden dene" variant="secondary" size="sm" onPress={() => run.mutate(null)} /></View>}
      {!working && !!data.errorCode && <Notice>{why[data.errorCode] ?? why.unexpected}</Notice>}
      {!working && data.status === "failed" && <Button label="Yeniden dene" onPress={() => run.mutate(null)} />}
      {!working && data.status === "needs_input" && (
        <View style={{ gap: 8 }}>
          <TextField multiline value={extra} onChangeText={setExtra} maxLength={10000} placeholder="Açıklamayı yapıştır ya da ör. “Café de Flore, Paris” yaz" accessibilityLabel="Açıklama ya da yer adları" />
          <Button label="Yerleri bul" disabled={!extra.trim()} onPress={() => run.mutate(extra.trim())} />
        </View>
      )}

      {!working && !!data.candidates.length && (
        <>
          {!!pins.length && <Segmented value={view} onChange={setView} options={[["list", "Liste"], ["map", "Harita"]]} />}
          {view === "map" && !!pins.length ? (
            <PlaceMap places={pins} height={460} focus={focus} onSelect={(cid) => { setFocus(cid); setView("list"); }} />
          ) : (
            <>
              {!simpleHome && savedPlaces.length > 0 && (
                <Card style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <T style={{ flex: 1 }}>Oraya mı gidiyorsun? {savedPlaces.length === 1 ? "Bu yeri" : `${savedPlaces.length} yerin hepsini`} bir geziye ekle, günleri birlikte planlayalım.</T>
                  <Button label="Geziye ekle" icon="map" size="sm" onPress={() => setToTrip(true)} />
                </Card>
              )}
              {simpleHome && map && ready.length + savedPlaces.length > 0 && (
                <>
                  <Button label={ready.length + savedPlaces.length > 1 ? `Hepsini “${map.title}” haritasına ekle` : `“${map.title}” haritasına ekle`} icon="users" size="lg" block
                    busy={toMap.isPending} disabled={toMap.isPending || saveAll.isPending} onPress={() => toMap.mutate(map)} />
                  {(maps?.length ?? 0) > 1 && <Button label="Başka haritaya ekle" variant="ghost" size="sm" onPress={() => setWhich(true)} />}
                  {!!ready.length && <Button label="Sadece bana kaydet" icon="lock" variant="secondary" size="lg" block busy={saveAll.isPending} disabled={toMap.isPending || saveAll.isPending} onPress={() => saveAll.mutate(null)} />}
                  <ErrorNote error={toMap.error ?? saveAll.error} />
                </>
              )}
              {simpleHome && !map && !!ready.length && (
                <>
                  <Button label={ready.length > 1 ? "Hepsini kaydet" : "Kaydet"} icon="check" size="lg" block busy={saveAll.isPending} disabled={saveAll.isPending} onPress={() => saveAll.mutate(null)} />
                  <ErrorNote error={saveAll.error} />
                </>
              )}
              {!simpleHome && ready.length > 1 && (
                <Button label="Hepsini kaydet" icon="check-square" size="lg" block onPress={() => setBulk(true)} />
              )}
              {data.candidates.map((c) => (
                <CandidateCard key={c.id} c={c} match={matchOf(c)} setMatch={(m) => setChosen((s) => ({ ...s, [c.id]: m }))}
                  focused={focus === c.id} onFocus={() => { setFocus(c.id); setView("map"); }} refresh={refresh} map={simpleHome ? map : undefined} only={live.length === 1} />
              ))}
            </>
          )}
        </>
      )}
      {toTrip && <TripPicker placeIds={savedPlaces.map((p) => p.id)} suggestion={savedPlaces[0]?.city} onClose={() => setToTrip(false)} />}
      {which && (
        <Sheet title="Hangi haritaya?" onClose={() => setWhich(false)}>
          {maps?.map((m) => <Option key={m.id} title={m.title} detail={[m.members.filter((x) => !x.me).map((x) => x.name).join(", "), plural(m.placeCount, "yer")].filter(Boolean).join(" · ")} disabled={toMap.isPending} onPress={() => toMap.mutate(m)} />)}
          <ErrorNote error={toMap.error} />
        </Sheet>
      )}
      {bulk && <CollectionPicker title={`${plural(ready.length, "yer")} nereye kaydedilsin?`} onClose={() => setBulk(false)} busy={saveAll.isPending} error={saveAll.error} onPick={(cid) => saveAll.mutate(cid)} />}
    </Screen>
  );
}

/** The post the places came from: its cover, if it has one, and its title, opening the original. */
function SourceLink({ url, title, image }: { url: string; title: string; image: string | null }) {
  const pal = usePalette();
  const [broken, setBroken] = useState(false);
  const cover = image && !broken;
  return (
    <Pressable accessible={false} onPress={() => { void Linking.openURL(url); }}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, opacity: pressed ? 0.7 : 1 })}>
      {cover && <Image source={{ uri: image }} onError={() => setBroken(true)} style={{ width: 56, height: 72, borderRadius: 10, backgroundColor: pal.surfaceMuted }} />}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T size={cover ? "body" : "label"} weight={cover ? "medium" : "regular"} tone={cover ? "default" : "muted"} lines={cover ? 2 : 1}>{cover ? title : `↗ ${title}`}</T>
        {cover && <T size="label" tone="accent">Orijinalini aç ↗</T>}
      </View>
    </Pressable>
  );
}

export default function AnalysisScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SignedIn title="Bulunan yerler">{id ? <AnalysisView id={id} /> : <Screen back><T tone="muted">Gösterilecek bir şey yok.</T></Screen>}</SignedIn>;
}
