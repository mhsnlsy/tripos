import { useState } from "react";
import { Image, Linking, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { radius } from "@tripos/design-system";
import { PlaceMap } from "../../components/place-map";
import {
  Button, Card, CategoryIcon, ErrorNote, IconButton, List, LoadingState, Row, Screen, SectionHead, Sheet, SignedIn, T, TextField, usePalette,
} from "../../components/ui";
import { api, type PlaceDetail, type PlaceSource } from "../../lib/api";
import { categoryLabel, hostOf, mapsPlaceUrl, platformName, timeAgo } from "../../lib/format";

/** Opens only web addresses: a source or website link comes from a shared post and could be anything. */
const openWeb = (url: string | null) => { if (url && /^https?:\/\//i.test(url)) void Linking.openURL(url); };

function SourceCard({ s }: { s: PlaceSource }) {
  const c = usePalette();
  const [broken, setBroken] = useState(false);
  const label = platformName[s.platform] ?? "Link";
  return (
    <Card onPress={s.url && /^https?:\/\//i.test(s.url) ? () => openWeb(s.url) : () => router.push(`/analysis/${s.analysisId}`)}
      accessibilityLabel={`Open the ${label} post`}>
      <View style={{ flexDirection: "row", gap: 12 }}>
        {s.image && !broken ? (
          <Image source={{ uri: s.image }} onError={() => setBroken(true)}
            style={{ width: 64, height: 84, borderRadius: radius.md, backgroundColor: c.surfaceMuted }} />
        ) : (
          <View style={{ width: 64, height: 84, borderRadius: radius.md, backgroundColor: c.surfaceMuted, alignItems: "center", justifyContent: "center" }}>
            <Feather name="link-2" size={18} color={c.textMuted} />
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <T size="label" tone="muted">{label}{s.author ? ` · ${s.author}` : ""} · {timeAgo(s.sharedAt)}</T>
          {!!s.title && <T weight="medium" lines={2}>{s.title}</T>}
          {!!s.evidence && <T size="label" tone="muted" lines={3}>“{s.evidence}”</T>}
          {!s.title && !!s.url && <T size="label" tone="muted" lines={1}>{hostOf(s.url)}</T>}
        </View>
      </View>
    </Card>
  );
}

function PlaceView({ id }: { id: string }) {
  const pal = usePalette();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["place", id], queryFn: () => api<PlaceDetail>(`/places/${id}`) });
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const save = useMutation({
    mutationFn: (note: string) => api(`/places/${id}`, "PATCH", { note }),
    onSuccess: () => { setEditing(false); void qc.invalidateQueries({ queryKey: ["place", id] }); },
  });
  if (q.isPending) return <Screen back><LoadingState /></Screen>;
  if (q.error) return <Screen back><ErrorNote error={q.error} /></Screen>;
  const p = q.data;
  const where = [p.city, p.country].filter(Boolean).join(", ");
  const edit = () => { save.reset(); setText(p.note ?? ""); setEditing(true); };
  return (
    <Screen back title={p.name} meta={[categoryLabel[p.category] ?? "Place", where].filter(Boolean).join(" · ")}
      onRefresh={() => void q.refetch()} refreshing={q.isRefetching}>
      {p.latitude !== null && <PlaceMap places={[p]} height={200} focus={p.id} />}
      {!!p.address && (
        <View style={{ flexDirection: "row", gap: 6 }}>
          <Feather name="map-pin" size={14} color={pal.textMuted} style={{ marginTop: 3 }} />
          <T tone="muted" selectable style={{ flex: 1 }}>{p.address}</T>
        </View>
      )}
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <Button label="Google Maps" icon="external-link" size="sm" variant="secondary" onPress={() => { void Linking.openURL(mapsPlaceUrl(p)); }} />
        {!!p.website && <Button label="Website" icon="globe" size="sm" variant="secondary" onPress={() => openWeb(p.website)} />}
      </View>

      <SectionHead title="Your note" action={p.note ? "Edit" : undefined} onAction={p.note ? edit : undefined} />
      {p.note ? (
        <Card onPress={edit} accessibilityLabel="Edit note"><T selectable>{p.note}</T></Card>
      ) : (
        <Button label="Add a note" icon="file-text" variant="ghost" onPress={edit} />
      )}

      {!!p.sources.length && (
        <>
          <SectionHead title={p.sources.length === 1 ? "Found in" : `Found in ${p.sources.length} posts`} />
          {p.sources.map((s) => <SourceCard key={s.id} s={s} />)}
        </>
      )}

      {!!p.collections.length && (
        <>
          <SectionHead title="Collections" />
          <List>
            {p.collections.map((col, i) => (
              <Row key={col.id} last={i === p.collections.length - 1} title={col.title} detail={col.note}
                leading={<CategoryIcon category={p.category} />} onPress={() => router.push(`/collection/${col.id}`)} />
            ))}
          </List>
        </>
      )}
      {!!p.trips.length && (
        <>
          <SectionHead title="Trips" />
          <List>
            {p.trips.map((t, i) => (
              <Row key={t.id} last={i === p.trips.length - 1} title={t.title}
                detail={t.days.length ? `Day ${t.days.join(", ")}` : null} onPress={() => router.push(`/trip/${t.id}`)} />
            ))}
          </List>
        </>
      )}

      {editing && (
        <Sheet title={p.name} onClose={() => setEditing(false)}>
          <TextField multiline value={text} onChangeText={setText} maxLength={2000}
            placeholder="What to order, who told you about it, best time to go…" accessibilityLabel="Note" autoFocus />
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <View style={{ flex: 1 }}><Button label="Save note" size="lg" block disabled={save.isPending} onPress={() => save.mutate(text)} /></View>
            {!!p.note && <IconButton icon="trash-2" label="Delete note" disabled={save.isPending} onPress={() => save.mutate("")} />}
          </View>
          <ErrorNote error={save.error} />
        </Sheet>
      )}
    </Screen>
  );
}

export default function Page() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SignedIn title="Place">{id ? <PlaceView id={id} /> : null}</SignedIn>;
}
