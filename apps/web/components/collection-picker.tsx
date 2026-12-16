"use client";
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, Plus } from "lucide-react";
import { api, type Collection } from "../lib/api";
import { Button, ErrorNote, LoadingState, Sheet, TextField } from "./ui";

export function CollectionPicker({ title: heading = "Save to", onPick, onClose, busy, error }: { title?: string; onPick: (collectionId: string | null) => void; onClose: () => void; busy: boolean; error: unknown }) {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["collections"], queryFn: () => api<{ items: Collection[] }>("/collections") });
  const [title, setTitle] = useState("");
  const create = useMutation({
    mutationFn: (t: string) => api<{ id: string }>("/collections", "POST", { title: t }),
    onSuccess: (r) => { void qc.invalidateQueries({ queryKey: ["collections"] }); onPick(r.id); },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); if (title.trim()) create.mutate(title.trim()); };
  return (
    <Sheet title={heading} onClose={onClose}>
      {list.isPending ? <LoadingState /> : (
        <ul className="options">
          {list.data?.items.length === 0 && (
            <li><button type="button" disabled={busy} onClick={() => onPick(null)}><span className="cat"><Bookmark size={16} /></span><span><strong>Saved</strong><small>Your default collection</small></span></button></li>
          )}
          {list.data?.items.map((c) => (
            <li key={c.id}><button type="button" disabled={busy} onClick={() => onPick(c.id)}><span className="cat"><Bookmark size={16} /></span><span><strong>{c.title}</strong><small>{c.placeCount} saved</small></span></button></li>
          ))}
        </ul>
      )}
      <form className="searchbar" onSubmit={submit}>
        <TextField value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="New collection, e.g. Istanbul cafés" aria-label="New collection name" />
        <Button type="submit" variant="secondary" disabled={!title.trim() || create.isPending || busy}><Plus size={15} /> Create</Button>
      </form>
      {busy && <p className="muted" role="status">Saving…</p>}
      <ErrorNote error={error ?? create.error ?? list.error} />
    </Sheet>
  );
}
