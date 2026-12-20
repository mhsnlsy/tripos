import { useCallback, useEffect, useRef, useState } from "react";
import { Image, Linking, Pressable, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CollectionPicker } from "../../components/collection-picker";
import { PlaceMap } from "../../components/place-map";
import { PlaceSearch } from "../../components/place-search";
import { TripPicker } from "../../components/trip-picker";
import {
  Button, Card, CategoryIcon, ErrorNote, ErrorState, LoadingState, Notice, Option, Pill, Screen, Segmented, Sheet, SignedIn, T, TextField, toast, usePalette,
} from "../../components/ui";
import { api, type Analysis, type Candidate, type PlaceMatch } from "../../lib/api";
import { categoryLabel, hostOf, mapsPlaceUrl, platformName, plural } from "../../lib/format";

/** Where in a shared video a place was found. Captions and links need no label. */
const evidenceLabel: Record<string, string> = { transcript: "Said in the video", on_screen_text: "On screen in the video" };

const confidence = { high: "Sure", medium: "Likely", low: "Unsure" } as const;
const why: Record<string, string> = {
  no_readable_content: "This app or site didn’t let TripOS read the post. Paste its caption, or just write the places you saw.",
  no_places_found: "TripOS read it, but no place is named. If you know where it is, write the name below.",
  extraction_unavailable: "Place detection is unavailable right now. Your link is saved, so you can try again shortly.",
  unexpected: "Something broke on our side. Your link is saved, so you can try again.",
};
const WORKING = ["received", "resolving", "extracting", "matching"];
const stepOf: Record<string, number> = { received: 0, resolving: 0, extracting: 1, matching: 2 };

function CandidateCard({ c, match, setMatch, focused, onFocus, refresh }: {
  c: Candidate; match: PlaceMatch | null; setMatch: (m: PlaceMatch) => void; focused: boolean; onFocus: () => void; refresh: () => void;
}) {
  const pal = usePalette();
  const [sheet, setSheet] = useState<"search" | "matches" | "save" | "trip" | null>(null);
  const close = useCallback(() => setSheet(null), []);
  const decide = useMutation({
    mutationFn: (body: object) => api(`/candidates/${c.id}`, "POST", body),
    onSuccess: (_r, body) => {
      setSheet(null); refresh();
      const d = (body as { decision?: string }).decision;
      if (d === "save") toast(`Saved ${c.name}`); else if (d === "reject") toast("Marked as not a place");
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
          <T size="label" tone="muted">{categoryLabel[c.category] ?? "Place"}{where ? ` · ${where}` : ""}</T>
        </View>
        {saved ? <Pill label="Saved" tone="positive" /> : !rejected && <Pill label={confidence[c.confidenceLevel]} tone={c.confidenceLevel} />}
      </View>
      {!rejected && c.evidence.slice(0, 2).map((e, i) => (
        <View key={i} style={{ borderLeftWidth: 2, borderColor: pal.border, paddingLeft: 10 }}>
          {!!evidenceLabel[e.type] && <T size="label" tone="faint">{evidenceLabel[e.type]}</T>}
          <T size="label" tone="muted">{e.description}</T>
        </View>
      ))}
      {shown ? (
        <View style={{ flexDirection: "row", gap: 6, alignItems: "flex-start" }}>
          <Feather name="map-pin" size={13} color={pal.textMuted} style={{ marginTop: 3 }} />
          <T size="label" tone="muted" style={{ flex: 1 }}>{shown.address ?? "On the map"}{shown.name !== c.name && !saved ? `  · matched from “${c.name}”` : ""}</T>
        </View>
      ) : !rejected && <T size="label" tone="muted">Not found on the map yet. Search for it to save it.</T>}
      {!saved && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {rejected ? (
            <Button label="Undo" icon="rotate-ccw" variant="ghost" size="sm" disabled={decide.isPending} onPress={() => decide.mutate({ decision: "restore" })} />
          ) : (
            <>
              {match
                ? <Button label="Save" icon="check" size="sm" disabled={decide.isPending} onPress={() => setSheet("save")} />
                : <Button label="Find on map" icon="search" size="sm" onPress={() => setSheet("search")} />}
              {match && <Button variant="secondary" size="sm" label={c.matches.length > 1 ? `Not this one? (${c.matches.length})` : "Correct"} onPress={() => setSheet(c.matches.length > 1 ? "matches" : "search")} />}
              <Button label="Not a place" icon="x" variant="ghost" size="sm" disabled={decide.isPending} onPress={() => decide.mutate({ decision: "reject" })} />
            </>
          )}
        </View>
      )}
      {saved && shown && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {c.place && <Button label="Add to trip" icon="map" size="sm" variant="secondary" onPress={() => setSheet("trip")} />}
          <Button label="Google Maps" icon="external-link" variant="ghost" size="sm" onPress={() => { void Linking.openURL(mapsPlaceUrl({ ...shown })); }} />
        </View>
      )}
      {sheet === "trip" && c.place && <TripPicker placeIds={[c.place.id]} suggestion={c.place.city ?? c.city} onClose={close} />}
      {!sheet && <ErrorNote error={decide.error} />}
      {sheet === "matches" && (
        <Sheet title="Which one is it?" onClose={close}>
          {c.matches.map((m) => (
            <Option key={m.providerPlaceId} title={m.name} detail={m.address} leading={<CategoryIcon category={m.category} />} onPress={() => { setMatch(m); close(); }} />
          ))}
          <Button label="Search for something else" icon="search" variant="secondary" onPress={() => setSheet("search")} />
        </Sheet>
      )}
      {sheet === "search" && (
        <Sheet title="Find the place" onClose={close}>
          <PlaceSearch initial={[c.name, c.city].filter(Boolean).join(", ")} onPick={(m) => { setMatch(m); close(); }} />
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
  const [bulk, setBulk] = useState(false);
  const [toTrip, setToTrip] = useState(false);
  const [view, setView] = useState<"list" | "map">("list");
  const refresh = useCallback(() => {
    for (const k of [["analysis", id], ["home"], ["collections"], ["collection"], ["places"]]) void qc.invalidateQueries({ queryKey: k });
  }, [qc, id]);
  const matchOf = (c: Candidate) => chosen[c.id] ?? c.matches[0] ?? null;
  const open = q.data?.candidates.filter((c) => c.status === "pending" || c.status === "needs_review") ?? [];
  const ready = open.filter((c) => matchOf(c));
  const saveAll = useMutation({
    mutationFn: async (collectionId: string | null) => {
      for (const c of ready) await api(`/candidates/${c.id}`, "POST", { decision: "save", place: matchOf(c), collectionId });
    },
    onSuccess: () => { setBulk(false); refresh(); toast(`Saved ${ready.length} places`); },
    onError: () => refresh(),
  });

  if (q.isPending) return <Screen back="Home"><LoadingState /></Screen>;
  if (q.error) return <Screen back="Home"><ErrorState error={q.error} onRetry={() => void q.refetch()} /></Screen>;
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
    <Screen back="Home" onRefresh={() => void q.refetch()} refreshing={q.isRefetching}
      meta={`${source.url ? platformName[source.platform] ?? hostOf(source.url) : "Shared text"}${source.author ? ` · ${source.author}` : ""}`}
      title={working ? "Looking for places…" : live.length ? `${plural(live.length, "place")} found` : "No places yet"}>
      {source.url
        ? <SourceLink url={source.url} title={source.title || source.url} image={source.image} />
        : !!source.text && <T tone="muted" lines={3}>{source.text}</T>}

      {working && !run.error && (
        <Card>
          {["Reading the post", "Picking out places", "Checking the map"].map((s, i) => (
            <View key={s} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Feather name={i < step ? "check-circle" : i === step ? "loader" : "circle"} size={16} color={i <= step ? "#F0531C" : "#A3A3A3"} />
              <T weight={i === step ? "medium" : "regular"} tone={i > step ? "faint" : "default"}>{s}</T>
            </View>
          ))}
          <T size="label" tone="muted">This usually takes 10 to 30 seconds. You can leave this screen; the result will be waiting on Home.</T>
        </Card>
      )}
      {!!run.error && <View style={{ gap: 8 }}><ErrorNote error={run.error} /><Button label="Try again" variant="secondary" size="sm" onPress={() => run.mutate(null)} /></View>}
      {!working && !!data.errorCode && <Notice>{why[data.errorCode] ?? why.unexpected}</Notice>}
      {!working && data.status === "failed" && <Button label="Try again" onPress={() => run.mutate(null)} />}
      {!working && data.status === "needs_input" && (
        <View style={{ gap: 8 }}>
          <TextField multiline value={extra} onChangeText={setExtra} maxLength={10000} placeholder="Paste the caption, or write e.g. “Café de Flore, Paris”" accessibilityLabel="Caption or place names" />
          <Button label="Find places" disabled={!extra.trim()} onPress={() => run.mutate(extra.trim())} />
        </View>
      )}

      {!working && !!data.candidates.length && (
        <>
          {!!pins.length && <Segmented value={view} onChange={setView} options={[["list", "List"], ["map", "Map"]]} />}
          {view === "map" && !!pins.length ? (
            <PlaceMap places={pins} height={460} focus={focus} onSelect={(cid) => { setFocus(cid); setView("list"); }} />
          ) : (
            <>
              {savedPlaces.length > 0 && (
                <Card style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <T style={{ flex: 1 }}>Going there? Add {savedPlaces.length === 1 ? "it" : `all ${savedPlaces.length}`} to a trip and I’ll help plan the days.</T>
                  <Button label="Add to trip" icon="map" size="sm" onPress={() => setToTrip(true)} />
                </Card>
              )}
              {ready.length > 1 && (
                <Card style={{ flexDirection: "row", alignItems: "center" }}>
                  <T style={{ flex: 1 }}><T weight="semibold">{ready.length}</T> places are ready to save</T>
                  <Button label="Save all" icon="check-square" size="sm" onPress={() => setBulk(true)} />
                </Card>
              )}
              {data.candidates.map((c) => (
                <CandidateCard key={c.id} c={c} match={matchOf(c)} setMatch={(m) => setChosen((s) => ({ ...s, [c.id]: m }))}
                  focused={focus === c.id} onFocus={() => { setFocus(c.id); setView("map"); }} refresh={refresh} />
              ))}
            </>
          )}
        </>
      )}
      {toTrip && <TripPicker placeIds={savedPlaces.map((p) => p.id)} suggestion={savedPlaces[0]?.city} onClose={() => setToTrip(false)} />}
      {bulk && <CollectionPicker title={`Save ${plural(ready.length, "place")} to`} onClose={() => setBulk(false)} busy={saveAll.isPending} error={saveAll.error} onPick={(cid) => saveAll.mutate(cid)} />}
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
        {cover && <T size="label" tone="accent">Open the original ↗</T>}
      </View>
    </Pressable>
  );
}

export default function AnalysisScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SignedIn title="Places">{id ? <AnalysisView id={id} /> : <Screen back><T tone="muted">Nothing to show.</T></Screen>}</SignedIn>;
}
