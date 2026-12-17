import { useState } from "react";
import { View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Collection } from "../lib/api";
import { Button, ErrorNote, IconTile, LoadingState, Option, Sheet, T, TextField } from "./ui";

export function CollectionPicker({ title: heading = "Save to", onPick, onClose, busy, error }: {
  title?: string; onPick: (collectionId: string | null) => void; onClose: () => void; busy: boolean; error: unknown;
}) {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["collections"], queryFn: () => api<{ items: Collection[] }>("/collections") });
  const [title, setTitle] = useState("");
  const create = useMutation({
    mutationFn: (t: string) => api<{ id: string }>("/collections", "POST", { title: t }),
    onSuccess: (r) => { void qc.invalidateQueries({ queryKey: ["collections"] }); onPick(r.id); },
  });
  return (
    <Sheet title={heading} onClose={onClose}>
      {list.isPending ? <LoadingState /> : (
        <View style={{ gap: 8 }}>
          {list.data?.items.length === 0 && <Option title="Saved" detail="Your default collection" leading={<IconTile icon="bookmark" />} disabled={busy} onPress={() => onPick(null)} />}
          {list.data?.items.map((c) => (
            <Option key={c.id} title={c.title} detail={`${c.placeCount} saved`} leading={<IconTile icon="bookmark" />} disabled={busy} onPress={() => onPick(c.id)} />
          ))}
        </View>
      )}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <TextField style={{ flex: 1 }} value={title} onChangeText={setTitle} maxLength={80} placeholder="New collection, e.g. Istanbul cafés" accessibilityLabel="New collection name"
          onSubmitEditing={() => title.trim() && create.mutate(title.trim())} />
        <Button label="Create" icon="plus" variant="secondary" disabled={!title.trim() || create.isPending || busy} onPress={() => create.mutate(title.trim())} />
      </View>
      {busy && <T tone="muted">Saving…</T>}
      <ErrorNote error={error ?? create.error ?? list.error} />
    </Sheet>
  );
}
