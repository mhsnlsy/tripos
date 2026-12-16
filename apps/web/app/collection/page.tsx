"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Pencil, Plus, StickyNote, Trash2 } from "lucide-react";
import { PlaceMap } from "../../components/place-map";
import { PlaceSearch } from "../../components/place-search";
import { Button, CategoryIcon, EmptyState, ErrorNote, LoadingState, Sheet, SignedIn, TextField } from "../../components/ui";
import { api, type CollectionDetail, type Place, type PlaceMatch } from "../../lib/api";

function View() {
  const id = useSearchParams().get("id");
  const router = useRouter();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["collection", id], enabled: !!id, queryFn: () => api<CollectionDetail>(`/collections/${id}`) });
  const [sheet, setSheet] = useState<"add" | "edit" | "delete" | { note: Place } | { remove: Place } | null>(null);
  const [view, setView] = useState<"list" | "map">("list");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const close = useCallback(() => setSheet(null), []);
  const act = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => {
      setSheet(null);
      for (const k of ["collection", "collections", "places", "home", "trip"]) void qc.invalidateQueries({ queryKey: [k] });
    },
  });
  if (!id) return <p className="muted">Nothing to show.</p>;
  if (q.isPending) return <LoadingState />;
  if (q.error) return <ErrorNote error={q.error} />;
  const c = q.data;
  const open = (s: typeof sheet) => { act.reset(); setSheet(s); };
  return (
    <div className="stack">
      <Link href="/collections" className="back"><ArrowLeft size={18} /> Collections</Link>
      <header>
        <div className="page-head">
          <h1 className="smaller">{c.title}</h1>
          <div className="icons">
            <button type="button" className="icon-btn" aria-label="Edit collection" onClick={() => { setTitle(c.title); setText(c.description ?? ""); open("edit"); }}><Pencil size={19} /></button>
            <button type="button" className="icon-btn" aria-label="Delete collection" onClick={() => open("delete")}><Trash2 size={19} /></button>
          </div>
        </div>
        {c.description && <p className="muted">{c.description}</p>}
      </header>
      <div className="toolbar">
        <div className="tabs" role="tablist">
          {(["list", "map"] as const).map((v) => <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)}>{v === "list" ? "List" : "Map"}</button>)}
        </div>
        <Button onClick={() => open("add")}><Plus size={18} /> Add place</Button>
      </div>
      {!c.places.length ? <EmptyState title="No places here yet" body="Add one by name, or confirm places from something you share." />
        : view === "map" ? <PlaceMap places={c.places} tall /> : (
        <ul className="candidates">
          {c.places.map((p) => (
            <li key={p.id} className="candidate">
              <div className="candidate-head">
                <CategoryIcon category={p.category} />
                <div className="rowtext"><strong>{p.name}</strong><small>{p.address}</small></div>
              </div>
              {p.note && <blockquote>{p.note}</blockquote>}
              <div className="actions">
                <Button variant="quiet" onClick={() => { setText(p.note ?? ""); open({ note: p }); }}><StickyNote size={17} /> {p.note ? "Edit note" : "Add note"}</Button>
                <Button variant="quiet" onClick={() => open({ remove: p })}>Remove</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {sheet === "add" && (
        <Sheet title="Add a place" onClose={close}>
          <PlaceSearch onPick={(m: PlaceMatch) => act.mutate(() => api("/places", "POST", { place: m, collectionId: id }))} />
          <ErrorNote error={act.error} />
        </Sheet>
      )}
      {sheet === "edit" && (
        <Sheet title="Edit collection" onClose={close}>
          <form className="form" onSubmit={(e) => { e.preventDefault(); if (title.trim()) act.mutate(() => api(`/collections/${id}`, "PUT", { title, description: text })); }}>
            <TextField value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} aria-label="Name" />
            <TextField value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Description (optional)" aria-label="Description" />
            <Button type="submit" disabled={!title.trim() || act.isPending}>Save</Button>
            <ErrorNote error={act.error} />
          </form>
        </Sheet>
      )}
      {sheet === "delete" && (
        <Sheet title={`Delete “${c.title}”?`} onClose={close}>
          <p className="muted">The collection and its notes will be deleted. This can’t be undone.</p>
          <div className="actions">
            <Button variant="danger" disabled={act.isPending} onClick={() => act.mutate(async () => { await api(`/collections/${id}`, "DELETE"); router.replace("/collections"); })}>Delete collection</Button>
            <Button variant="quiet" onClick={close}>Keep it</Button>
          </div>
          <ErrorNote error={act.error} />
        </Sheet>
      )}
      {sheet && typeof sheet === "object" && "note" in sheet && (
        <Sheet title={sheet.note.name} onClose={close}>
          <form className="form" onSubmit={(e) => { e.preventDefault(); const p = sheet.note; act.mutate(() => api(`/collections/${id}/places/${p.id}`, "PATCH", { note: text })); }}>
            <textarea className="field" rows={4} value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="What do you want to remember?" aria-label="Note" autoFocus />
            <Button type="submit" disabled={act.isPending}>Save note</Button>
            <ErrorNote error={act.error} />
          </form>
        </Sheet>
      )}
      {sheet && typeof sheet === "object" && "remove" in sheet && (
        <Sheet title={`Remove ${sheet.remove.name}?`} onClose={close}>
          <p className="muted">It leaves this collection, together with its note here.</p>
          <div className="actions">
            <Button variant="danger" disabled={act.isPending} onClick={() => { const p = sheet.remove; act.mutate(() => api(`/collections/${id}/places/${p.id}`, "DELETE")); }}>Remove</Button>
            <Button variant="quiet" onClick={close}>Keep it</Button>
          </div>
          <ErrorNote error={act.error} />
        </Sheet>
      )}
    </div>
  );
}
export default function Page() {
  return <SignedIn title="Collection"><Suspense fallback={<LoadingState />}><View /></Suspense></SignedIn>;
}
