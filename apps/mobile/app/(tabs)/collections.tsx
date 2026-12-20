import { useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, EmptyState, ErrorNote, ErrorState, Field, IconTile, List, LoadingState, Row, Screen, Sheet, SignedIn, T, TextField } from "../../components/ui";
import { api, type Collection } from "../../lib/api";
import { plural } from "../../lib/format";

function Collections() {
  const params = useLocalSearchParams<{ new?: string }>();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["collections"], queryFn: () => api<{ items: Collection[] }>("/collections") });
  const [open, setOpen] = useState(false);
  useEffect(() => { if (params.new) setOpen(true); }, [params.new]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const create = useMutation({
    mutationFn: () => api<{ id: string }>("/collections", "POST", { title: title.trim(), description }),
    onSuccess: (r) => { setOpen(false); setTitle(""); setDescription(""); void qc.invalidateQueries({ queryKey: ["collections"] }); router.push(`/collection/${r.id}`); },
  });
  const items = q.data?.items ?? [];
  const total = items.reduce((n, c) => n + c.placeCount, 0);
  return (
    <Screen title="Collections" meta={items.length ? `${plural(items.length, "collection")} · ${plural(total, "place")}` : undefined}
      actions={<Button label="New" icon="plus" size="sm" onPress={() => setOpen(true)} />} onRefresh={() => void q.refetch()} refreshing={q.isRefetching}>
      {!!q.error && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
      {q.isPending && <LoadingState />}
      {q.data && !items.length && (
        <EmptyState icon="bookmark" title="Group places the way you think about them" body="Rome. Istanbul cafés. Birthday dinner ideas. Every place you save lands in a collection.">
          <Button label="New collection" icon="plus" onPress={() => setOpen(true)} />
        </EmptyState>
      )}
      {!!items.length && (
        <List>
          {items.map((c, i) => (
            <Row key={c.id} last={i === items.length - 1} title={c.title} detail={c.description} onPress={() => router.push(`/collection/${c.id}`)}
              leading={<IconTile icon="bookmark" />} trailing={<T size="label" tone="muted">{plural(c.placeCount, "place")}</T>} />
          ))}
        </List>
      )}
      {open && (
        <Sheet title="New collection" onClose={() => setOpen(false)}>
          <Field label="Name"><TextField value={title} onChangeText={setTitle} maxLength={80} placeholder="Istanbul cafés" autoFocus /></Field>
          <Field label="Description"><TextField value={description} onChangeText={setDescription} maxLength={1000} placeholder="Optional" /></Field>
          <Button label={create.isPending ? "Creating…" : "Create collection"} size="lg" block disabled={!title.trim() || create.isPending} onPress={() => create.mutate()} />
          <ErrorNote error={create.error} />
        </Sheet>
      )}
    </Screen>
  );
}
export default function Page() { return <SignedIn title="Collections"><Collections /></SignedIn>; }
