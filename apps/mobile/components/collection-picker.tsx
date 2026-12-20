import { collectionName } from "../lib/format";
import { useState } from "react";
import { View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Collection } from "../lib/api";
import { Button, ErrorNote, IconTile, LoadingState, Option, Sheet, T, TextField } from "./ui";

export function CollectionPicker({ title: heading = "Nereye kaydedilsin?", onPick, onClose, busy, error }: {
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
          {list.data?.items.length === 0 && <Option title="Kaydedilenler" detail="Varsayılan koleksiyonun" leading={<IconTile icon="bookmark" />} disabled={busy} onPress={() => onPick(null)} />}
          {list.data?.items.map((c) => (
            <Option key={c.id} title={collectionName(c.title)} detail={`${c.placeCount} yer`} leading={<IconTile icon="bookmark" />} disabled={busy} onPress={() => onPick(c.id)} />
          ))}
        </View>
      )}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <TextField style={{ flex: 1 }} value={title} onChangeText={setTitle} maxLength={80} placeholder="Yeni koleksiyon, ör. İstanbul kafeleri" accessibilityLabel="Yeni koleksiyonun adı"
          onSubmitEditing={() => title.trim() && create.mutate(title.trim())} />
        <Button label="Oluştur" icon="plus" variant="secondary" disabled={!title.trim() || create.isPending || busy} onPress={() => create.mutate(title.trim())} />
      </View>
      {busy && <T tone="muted">Kaydediliyor…</T>}
      <ErrorNote error={error ?? create.error ?? list.error} />
    </Sheet>
  );
}
