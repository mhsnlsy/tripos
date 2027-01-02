import { useMemo, useState } from "react";
import { FlatList, View } from "react-native";
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type HomeData, type Place, type PlaceMatch } from "../lib/api";
import { categoryLabel, plural, platformName } from "../lib/format";
import { canImport } from "../lib/google-import";
import { addToMap, type SharedMapSummary } from "../lib/shared-maps";
import { Composer } from "./composer";
import { PlaceSearch } from "./place-search";
import { Button, CategoryIcon, EmptyState, ErrorNote, IconTile, List, LoadingState, Option, Row, Sheet, T, TextField, toast, usePalette } from "./ui";

/** Every way a place gets in, in one sheet: a link, a video or screenshot, by name, the person's own places, Google. */
export function AddSheet({ map, onClose }: { map: SharedMapSummary | null; onClose: () => void }) {
  const c = usePalette();
  const qc = useQueryClient();
  const [step, setStep] = useState<"ways" | "search" | "mine">("ways");
  const recent = useQuery({ queryKey: ["home"], queryFn: () => api<HomeData>("/home") });
  const done = (what: string) => {
    for (const k of ["places", "collections", "home", "maps", "map"]) void qc.invalidateQueries({ queryKey: [k] });
    toast(what); onClose();
  };
  const save = useMutation({
    mutationFn: async (m: PlaceMatch) => {
      const { placeId } = await api<{ placeId: string }>("/places", "POST", { place: m, collectionId: null });
      if (map) await addToMap(map.id, [placeId]);
    },
    onSuccess: (_r, m) => done(map ? `${m.name} haritada` : `${m.name} kaydedildi`),
  });
  const go = <Feather name="chevron-right" size={16} color={c.textFaint} />;

  if (step === "search")
    return (
      <Sheet title="Adıyla ara" onClose={onClose}>
        <PlaceSearch busy={save.isPending} onPick={(m) => save.mutate(m)} />
        <ErrorNote error={save.error} />
      </Sheet>
    );
  if (step === "mine" && map) return <MinePicker map={map} onClose={onClose} onDone={done} />;
  const posts = (recent.data?.analyses ?? []).slice(0, 3);
  return (
    <Sheet title={map ? "Haritaya ekle" : "Yer ekle"} onClose={onClose}>
      <Composer onLeave={onClose} />
      <List>
        <Row title="Adıyla ara" leading={<IconTile icon="search" />} trailing={go} onPress={() => setStep("search")} last={!map && !canImport} />
        {map && <Row title="Yerlerimden seç" leading={<IconTile icon="map-pin" />} trailing={go} onPress={() => setStep("mine")} last={!canImport} />}
        {canImport && <Row title="Google Haritalar’dan aktar" leading={<IconTile icon="download" />} trailing={go} last onPress={() => { onClose(); router.push("/import"); }} />}
      </List>
      {!!posts.length && (
        <View style={{ gap: 8 }}>
          <T size="label" weight="medium" tone="muted">Son paylaştıkların</T>
          <List>
            {posts.map((a, i) => (
              <Row key={a.id} last={i === posts.length - 1} title={a.title || a.url?.replace(/^https?:\/\/(www\.)?/, "") || "Paylaşılan metin"}
                detail={[platformName[a.platform], a.placeCount ? plural(a.placeCount, "yer") : null].filter(Boolean).join(" · ")}
                trailing={go} onPress={() => { onClose(); router.push(`/analysis/${a.id}`); }} />
            ))}
          </List>
        </View>
      )}
    </Sheet>
  );
}

/** The person's own places, ticked one by one. Nothing is ticked beforehand: what goes on the map, the other person sees. */
function MinePicker({ map, onClose, onDone }: { map: SharedMapSummary; onClose: () => void; onDone: (what: string) => void }) {
  const q = useQuery({ queryKey: ["places"], queryFn: () => api<{ items: Place[] }>("/places") });
  const [text, setText] = useState("");
  const [on, setOn] = useState<ReadonlySet<string>>(new Set());
  const needle = text.trim().toLocaleLowerCase("tr");
  const items = useMemo(() => (q.data?.items ?? []).filter((p) => !needle || [p.name, p.city, p.address].some((v) => v?.toLocaleLowerCase("tr").includes(needle))), [q.data, needle]);
  const add = useMutation({ mutationFn: () => addToMap(map.id, [...on]), onSuccess: (n) => onDone(n ? `${n} yer haritada` : "Bunlar zaten haritada") });
  const flip = (id: string) => setOn((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  return (
    <Sheet title="Yerlerimden seç" onClose={onClose} scroll={false}>
      {q.isPending ? <LoadingState /> : !q.data?.items.length ? (
        q.error ? <ErrorNote error={q.error} /> : <EmptyState icon="map-pin" title="Henüz kayıtlı yerin yok" body="Bir video paylaştıkça yerlerin burada birikir." />
      ) : (
        <>
          <TextField value={text} onChangeText={setText} placeholder="Yerlerinde ara" accessibilityLabel="Yerlerimde ara" />
          <FlatList data={items} keyExtractor={(p) => p.id} extraData={on} keyboardShouldPersistTaps="handled" style={{ height: 320 }} contentContainerStyle={{ gap: 8 }}
            ListEmptyComponent={<T tone="muted">Aramana uyan yer yok.</T>}
            renderItem={({ item: p }) => (
              <Option title={p.name} detail={[categoryLabel[p.category] ?? "Yer", p.city].filter(Boolean).join(" · ")} leading={<CategoryIcon category={p.category} />} selected={on.has(p.id)} onPress={() => flip(p.id)} />
            )} />
          <Button label={on.size ? `${on.size} yeri haritaya ekle` : "Yer seç"} size="lg" block disabled={!on.size || add.isPending} busy={add.isPending} onPress={() => add.mutate()} />
          <ErrorNote error={add.error} />
        </>
      )}
    </Sheet>
  );
}
