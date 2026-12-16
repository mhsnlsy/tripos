"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, Plus } from "lucide-react";
import { Button, EmptyState, ErrorNote, LoadingState, Sheet, SignedIn, TextField } from "../../components/ui";
import { api, type Collection } from "../../lib/api";
import { plural } from "../../lib/format";

function View() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["collections"], queryFn: () => api<{ items: Collection[] }>("/collections") });
  const [open, setOpen] = useState(false);
  useEffect(() => { if (params.get("new")) setOpen(true); }, [params]);
  const close = useCallback(() => { setOpen(false); if (params.get("new")) router.replace("/collections"); }, [params, router]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const create = useMutation({
    mutationFn: () => api<{ id: string }>("/collections", "POST", { title, description }),
    onSuccess: (r) => { void qc.invalidateQueries({ queryKey: ["collections"] }); router.push(`/collection?id=${r.id}`); },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); if (title.trim()) create.mutate(); };
  const items = q.data?.items ?? [];
  const total = items.reduce((n, c) => n + c.placeCount, 0);
  return (
    <div className="page">
      <header className="head">
        <div>
          <h1>Collections</h1>
          {!!items.length && <span className="meta">{plural(items.length, "collection")} · {plural(total, "place")}</span>}
        </div>
        <div className="head-actions"><Button onClick={() => setOpen(true)}><Plus size={15} /> New collection</Button></div>
      </header>
      <ErrorNote error={q.error} />
      {q.isPending && <LoadingState rows={4} />}
      {q.data && !items.length && (
        <EmptyState icon={Bookmark} title="Group places the way you think about them" body="Rome. Istanbul cafés. Birthday dinner ideas. Every place you save lands in a collection.">
          <Button onClick={() => setOpen(true)}><Plus size={15} /> New collection</Button>
        </EmptyState>
      )}
      {!!items.length && (
        <ul className="tiles">
          {items.map((c) => (
            <li key={c.id} style={{ display: "grid" }}>
              <Link href={`/collection?id=${c.id}`} className="tile">
                <div className="tile-top">
                  <span className="cat lg"><Bookmark size={17} aria-hidden /></span>
                  <span className="meta">{plural(c.placeCount, "place")}</span>
                </div>
                <div style={{ display: "grid", gap: 3 }}>
                  <h3>{c.title}</h3>
                  {c.description && <p className="muted clamp" style={{ fontSize: 13 }}>{c.description}</p>}
                </div>
              </Link>
            </li>
          ))}
          <li style={{ display: "grid" }}>
            <button type="button" className="tile new" onClick={() => setOpen(true)}><Plus size={18} /> New collection</button>
          </li>
        </ul>
      )}
      {open && (
        <Sheet title="New collection" onClose={close}>
          <form className="form" onSubmit={submit}>
            <label>Name<TextField value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="Istanbul cafés" autoFocus /></label>
            <label>Description<TextField value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} placeholder="Optional" /></label>
            <Button type="submit" size="lg" disabled={!title.trim() || create.isPending}>Create collection</Button>
            <ErrorNote error={create.error} />
          </form>
        </Sheet>
      )}
    </div>
  );
}
export default function Page() {
  return <SignedIn title="Collections"><Suspense fallback={<div className="page"><LoadingState /></div>}><View /></Suspense></SignedIn>;
}
