import { useMemo, useState } from "react";
import { FlatList, View } from "react-native";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { space } from "@tripos/design-system";
import { Button, Option, Screen, T, TextField } from "../components/ui";
import { choosePlaces, useImport } from "../lib/google-import";
import { plainName } from "../lib/google-lists";

/** One list of a Google Maps export before the import starts: tick the places to bring in. */
export default function ImportListScreen() {
  const s = useImport();
  const index = Number(useLocalSearchParams<{ list?: string }>().list);
  const [text, setText] = useState("");
  const all = useMemo(() => s?.items.filter((i) => i.list === index) ?? [], [s, index]);
  const needle = plainName(text);
  const shown = useMemo(() => (needle ? all.filter((i) => plainName(`${i.from.name} ${i.from.note ?? ""}`).includes(needle)) : all), [all, needle]);
  if (s?.phase !== "choose" || !all.length) return <Redirect href="/import" />;
  const on = all.filter((i) => !i.off).length;
  const full = shown.every((i) => !i.off);
  return (
    <Screen back="Listeler" title={s.lists[index]?.title} meta={`${all.length} yerden ${on} tanesi seçili`} scroll={false} pad={false}>
      <View style={{ paddingHorizontal: space.lg, gap: space.sm, paddingBottom: space.sm }}>
        <TextField value={text} onChangeText={setText} placeholder="Listede ara" accessibilityLabel="Listede ara" returnKeyType="search" />
        {!!shown.length && (
          <Button size="sm" variant="ghost" label={needle ? (full ? "Görünenleri bırak" : "Görünenleri seç") : full ? "Tümünü bırak" : "Tümünü seç"} onPress={() => choosePlaces(shown, !full)} />
        )}
      </View>
      <FlatList data={shown} keyExtractor={(i) => i.from.key} keyboardShouldPersistTaps="handled" style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.md, gap: 8 }}
        ListEmptyComponent={<T tone="muted">Bu adla bir yer yok.</T>}
        renderItem={({ item }) => <Option title={item.from.name} detail={item.from.note ?? item.from.address} selected={!item.off} onPress={() => choosePlaces([item], !!item.off)} />} />
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xl }}>
        <Button label="Tamam" size="lg" block onPress={() => (router.canGoBack() ? router.back() : router.replace("/import"))} />
      </View>
    </Screen>
  );
}
