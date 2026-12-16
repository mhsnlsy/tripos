"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, ChevronRight, Plus } from "lucide-react";
import { Button, EmptyState, ErrorNote, LoadingState, Sheet, SignedIn, TextField } from "../../components/ui";
import { api, type Collection } from "../../lib/api";
import { plural } from "../../lib/format";

function View() {
  const router = useRouter();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["collections"], queryFn: () => api<{ items: Collection[] }>("/collections") });
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const create = useMutation({
    mutationFn: () => api<{ id: string }>("/collections", "POST", { title, description }),
    onSuccess: (r) => { void qc.invalidateQueries({ queryKey: ["collections"] }); router.push(`/collection?id=${r.id}`); },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); if (title.trim()) create.mutate(); };
  return (
    <div className="stack">
      <div className="page-head"><h1>Collections</h1><Button onClick={() => setOpen(true)}><Plus size={18} /> New</Button></div>
      <ErrorNote error={q.error} />
      {q.isPending && <LoadingState />}
      {q.data?.items.length === 0 && <EmptyState title="A shelf for every idea" body="Rome. Istanbul cafés. Summer 2027. Group the places you save however you think about them." />}
      <ul className="rows">
        {q.data?.items.map((c) => (
          <li key={c.id}>
            <Link href={`/collection?id=${c.id}`} className="rowlink">
              <span className="thumb"><Bookmark size={20} strokeWidth={1.6} aria-hidden /></span>
              <span className="rowtext"><strong>{c.title}</strong><small>{plural(c.placeCount, "place")}{c.description ? ` · ${c.description}` : ""}</small></span>
              <ChevronRight size={18} aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      {open && (
        <Sheet title="New collection" onClose={close}>
          <form className="form" onSubmit={submit}>
            <TextField value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="Name" aria-label="Name" autoFocus />
            <TextField value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} placeholder="Description (optional)" aria-label="Description" />
            <Button type="submit" disabled={!title.trim() || create.isPending}>Create collection</Button>
            <ErrorNote error={create.error} />
          </form>
        </Sheet>
      )}
    </div>
  );
}
export default function Page() { return <SignedIn title="Collections"><View /></SignedIn>; }
