import { useEffect, useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, EmptyState, ErrorNote, ErrorState, Field, IconTile, List, LoadingState, Row, Screen, Sheet, SignedIn, T, TextField } from "../../components/ui";
import { api, type Collection } from "../../lib/api";
import { collectionName, plural } from "../../lib/format";

/** The person's collections with a button to start one. Shown in the Places tab and on its own page. */
export function CollectionsPanel({ startOpen = false }: { startOpen?: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["collections"], queryFn: () => api<{ items: Collection[] }>("/collections") });
  const [open, setOpen] = useState(startOpen);
  useEffect(() => { if (startOpen) setOpen(true); }, [startOpen]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const create = useMutation({
    mutationFn: () => api<{ id: string }>("/collections", "POST", { title: title.trim(), description }),
    onSuccess: (r) => { setOpen(false); setTitle(""); setDescription(""); void qc.invalidateQueries({ queryKey: ["collections"] }); router.push(`/collection/${r.id}`); },
  });
  const items = q.data?.items ?? [];
  return (
    <View style={{ gap: 12 }}>
      {!!q.error && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
      {q.isPending && <LoadingState />}
      {q.data && !items.length && (
        <EmptyState icon="bookmark" title="Yerlerini kendi düzenine göre grupla" body="Roma. İstanbul kafeleri. Doğum günü yemeği fikirleri. Kaydettiğin her yer bir koleksiyona girer.">
          <Button label="Yeni koleksiyon" icon="plus" onPress={() => setOpen(true)} />
        </EmptyState>
      )}
      {!!items.length && (
        <>
          <Button label="Yeni koleksiyon" icon="plus" variant="secondary" block onPress={() => setOpen(true)} />
          <List>
            {items.map((c, i) => (
              <Row key={c.id} last={i === items.length - 1} title={collectionName(c.title)} detail={c.description} onPress={() => router.push(`/collection/${c.id}`)}
                leading={<IconTile icon="bookmark" />} trailing={<T size="label" tone="muted">{plural(c.placeCount, "yer")}</T>} />
            ))}
          </List>
        </>
      )}
      {open && (
        <Sheet title="Yeni koleksiyon" onClose={() => setOpen(false)}>
          <Field label="Ad"><TextField value={title} onChangeText={setTitle} maxLength={80} placeholder="İstanbul kafeleri" autoFocus accessibilityLabel="Koleksiyon adı" /></Field>
          <Field label="Açıklama"><TextField value={description} onChangeText={setDescription} maxLength={1000} placeholder="İsteğe bağlı" accessibilityLabel="Açıklama" /></Field>
          <Button label={create.isPending ? "Oluşturuluyor…" : "Koleksiyonu oluştur"} size="lg" block disabled={!title.trim() || create.isPending} onPress={() => create.mutate()} />
          <ErrorNote error={create.error} />
        </Sheet>
      )}
    </View>
  );
}

function Collections() {
  const params = useLocalSearchParams<{ new?: string }>();
  const q = useQuery({ queryKey: ["collections"], queryFn: () => api<{ items: Collection[] }>("/collections") });
  const items = q.data?.items ?? [];
  const total = items.reduce((n, c) => n + c.placeCount, 0);
  return (
    <Screen back="Yerler" title="Koleksiyonlar" meta={items.length ? `${plural(items.length, "koleksiyon")} · ${plural(total, "yer")}` : undefined}
      onRefresh={() => void q.refetch()} refreshing={q.isRefetching}>
      <CollectionsPanel startOpen={!!params.new} />
    </Screen>
  );
}
export default function Page() { return <SignedIn title="Koleksiyonlar"><Collections /></SignedIn>; }
