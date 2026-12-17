"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Bookmark, ExternalLink, MapPin, Pencil, Plus, StickyNote, Trash2, X } from "lucide-react";
import { PlaceMap } from "../../components/place-map";
import { PlaceSearch } from "../../components/place-search";
import { ShareButton, ShareSheet } from "../../components/share";
import { Button, CategoryIcon, EmptyState, ErrorNote, LoadingState, Sheet, SignedIn, TextField } from "../../components/ui";
import { api, type CollectionDetail, type Place, type PlaceMatch } from "../../lib/api";
import { categoryLabel, mapsPlaceUrl, plural } from "../../lib/format";

function View() {
  const id = useSearchParams().get("id");
  const router = useRouter();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["collection", id], enabled: !!id, queryFn: () => api<CollectionDetail>(`/collections/${id}`) });
  const [sheet, setSheet] = useState<"add" | "edit" | "delete" | "share" | { note: Place } | { remove: Place } | null>(null);
  const [view, setView] = useState<"list" | "map">("list");
  const [focus, setFocus] = useState<string | null>(null);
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
  if (!id) return <div className="page"><p className="muted">Nothing to show.</p></div>;
  if (q.isPending) return <div className="page"><LoadingState /></div>;
  if (q.error) return <div className="page"><ErrorNote error={q.error} /></div>;
  const c = q.data;
  const open = (s: typeof sheet) => { act.reset(); setSheet(s); };
  const cities = [...new Set(c.places.map((p) => p.city).filter(Boolean))];
  const pick = (pid: string) => { setFocus(pid); document.getElementById(`p-${pid}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" }); };
  return (
    <div className="page">
      <Link href="/collections" className="crumb"><ArrowLeft size={14} /> Collections</Link>
      <header className="head">
        <div>
          <span className="meta">{plural(c.places.length, "place")}{cities.length ? ` · ${cities.slice(0, 3).join(", ")}${cities.length > 3 ? ` +${cities.length - 3}` : ""}` : ""}</span>
          <h1>{c.title}</h1>
          {c.description && <p className="muted">{c.description}</p>}
        </div>
        <div className="head-actions">
          {!!c.places.length && (
            <div className="segmented only-narrow" role="tablist">
              {(["list", "map"] as const).map((v) => <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)}>{v === "list" ? "List" : "Map"}</button>)}
            </div>
          )}
          <ShareButton kind="collection" id={c.id} onClick={() => open("share")} />
          <button type="button" className="icon-btn bordered" aria-label="Edit collection" title="Edit" onClick={() => { setTitle(c.title); setText(c.description ?? ""); open("edit"); }}><Pencil size={15} /></button>
          <button type="button" className="icon-btn bordered" aria-label="Delete collection" title="Delete" onClick={() => open("delete")}><Trash2 size={15} /></button>
          <Button onClick={() => open("add")}><Plus size={15} /> Add place</Button>
        </div>
      </header>
      {!c.places.length ? (
        <EmptyState icon={Bookmark} title="Nothing saved here yet" body="Search for a place by name, or save places from a post you share with TripOS.">
          <Button onClick={() => open("add")}><Plus size={15} /> Add a place</Button>
        </EmptyState>
      ) : (
        <div className="split">
          <ul className={view === "map" ? "places list-pane hide" : "places list-pane"}>
            {c.places.map((p) => (
              <li key={p.id} id={`p-${p.id}`} className={focus === p.id ? "place focus" : "place"}>
                <div className="place-head">
                  <CategoryIcon category={p.category} large />
                  <button type="button" className="rowtext" onClick={() => setFocus(p.id)} disabled={p.latitude === null}>
                    <strong>{p.name}</strong>
                    <small>{categoryLabel[p.category] ?? "Place"}{p.city ? ` · ${p.city}` : ""}</small>
                  </button>
                  <div className="row-end reveal">
                    <button type="button" className="icon-btn" aria-label={p.note ? "Edit note" : "Add note"} title={p.note ? "Edit note" : "Add note"} onClick={() => { setText(p.note ?? ""); open({ note: p }); }}><StickyNote size={15} /></button>
                    <button type="button" className="icon-btn" aria-label="Remove from collection" title="Remove" onClick={() => open({ remove: p })}><X size={15} /></button>
                  </div>
                </div>
                {p.address && <p className="address"><MapPin size={13} aria-hidden /><span>{p.address}</span></p>}
                {p.note && <p className="note">{p.note}</p>}
                <div className="actions">
                  <a className="button ghost sm" href={mapsPlaceUrl(p)} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Google Maps</a>
                </div>
              </li>
            ))}
          </ul>
          <div className={view === "map" ? "map-pane show" : "map-pane"}>
            <PlaceMap places={c.places} tall focus={focus} onSelect={pick} />
          </div>
        </div>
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
            <label>Name<TextField value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} autoFocus /></label>
            <label>Description<TextField value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Optional" /></label>
            <Button type="submit" size="lg" disabled={!title.trim() || act.isPending}>Save</Button>
            <ErrorNote error={act.error} />
          </form>
        </Sheet>
      )}
      {sheet === "share" && <ShareSheet kind="collection" id={c.id} title={c.title} onClose={close} />}
      {sheet === "delete" && (
        <Sheet title={`Delete “${c.title}”?`} onClose={close}>
          <p className="muted">The collection and its notes will be deleted. This can’t be undone.</p>
          <div className="actions">
            <Button variant="danger" disabled={act.isPending} onClick={() => act.mutate(async () => { await api(`/collections/${id}`, "DELETE"); router.replace("/collections"); })}>Delete collection</Button>
            <Button variant="ghost" onClick={close}>Keep it</Button>
          </div>
          <ErrorNote error={act.error} />
        </Sheet>
      )}
      {sheet && typeof sheet === "object" && "note" in sheet && (
        <Sheet title={sheet.note.name} onClose={close}>
          <form className="form" onSubmit={(e) => { e.preventDefault(); const p = sheet.note; act.mutate(() => api(`/collections/${id}/places/${p.id}`, "PATCH", { note: text })); }}>
            <textarea className="field" rows={4} value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="What to order, who told you about it, best time to go…" aria-label="Note" autoFocus />
            <Button type="submit" size="lg" disabled={act.isPending}>Save note</Button>
            <ErrorNote error={act.error} />
          </form>
        </Sheet>
      )}
      {sheet && typeof sheet === "object" && "remove" in sheet && (
        <Sheet title={`Remove ${sheet.remove.name}?`} onClose={close}>
          <p className="muted">It leaves this collection, together with its note here.</p>
          <div className="actions">
            <Button variant="danger" disabled={act.isPending} onClick={() => { const p = sheet.remove; act.mutate(() => api(`/collections/${id}/places/${p.id}`, "DELETE")); }}>Remove</Button>
            <Button variant="ghost" onClick={close}>Keep it</Button>
          </div>
          <ErrorNote error={act.error} />
        </Sheet>
      )}
    </div>
  );
}
export default function Page() {
  return <SignedIn title="Collection"><Suspense fallback={<div className="page"><LoadingState /></div>}><View /></Suspense></SignedIn>;
}
