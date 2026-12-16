"use client";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MapPin, Search } from "lucide-react";
import { useCapture } from "../../components/capture";
import { PlaceMap } from "../../components/place-map";
import { Button, CategoryIcon, EmptyState, ErrorNote, LoadingState, SignedIn } from "../../components/ui";
import { api, type Place } from "../../lib/api";
import { categoryLabel, plural } from "../../lib/format";

function View() {
  const openCapture = useCapture();
  const q = useQuery({ queryKey: ["places"], queryFn: () => api<{ items: Place[] }>("/places") });
  const [text, setText] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const items = useMemo(() => q.data?.items ?? [], [q.data]);
  const cats = useMemo(() => {
    const n = new Map<string, number>();
    for (const p of items) n.set(p.category, (n.get(p.category) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  }, [items]);
  const needle = text.trim().toLocaleLowerCase();
  const shown = items.filter((p) => (!cat || p.category === cat)
    && (!needle || [p.name, p.city, p.address, p.country].some((v) => v?.toLocaleLowerCase().includes(needle))));
  const pick = (id: string) => { setFocus(id); document.getElementById(`m-${id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" }); };

  if (q.isPending) return <div className="page"><LoadingState /></div>;
  if (q.error) return <div className="page"><ErrorNote error={q.error} /></div>;
  if (!items.length) return (
    <div className="page">
      <header className="head"><div><h1>Map</h1></div></header>
      <EmptyState icon={MapPin} title="Your map fills up as you save" body="Share a post or paste a link, confirm the places, and they show up here.">
        <Button onClick={openCapture}>Find places</Button>
      </EmptyState>
    </div>
  );
  return (
    <div className="page full">
      <div className="atlas">
        <aside className="atlas-panel">
          <header>
            <div className="section-head"><h1 style={{ fontSize: 20 }}>Map</h1><span className="meta">{shown.length === items.length ? plural(items.length, "place") : `${shown.length} of ${items.length}`}</span></div>
            <label className="searchbar" style={{ position: "relative" }}>
              <Search size={15} aria-hidden style={{ position: "absolute", left: 11, top: 11, color: "var(--textFaint)" }} />
              <input className="field" style={{ paddingLeft: 32, height: 36 }} value={text} onChange={(e) => setText(e.target.value)} placeholder="Filter by name or city" aria-label="Filter places" />
            </label>
            {cats.length > 1 && (
              <div className="filter-row">
                <button type="button" className="chip" aria-pressed={!cat} onClick={() => setCat(null)}>All</button>
                {cats.map((k) => <button key={k} type="button" className="chip" aria-pressed={cat === k} onClick={() => setCat(cat === k ? null : k)}>{categoryLabel[k] ?? "Place"}</button>)}
              </div>
            )}
          </header>
          <ul className="scroll">
            {shown.map((p) => (
              <li key={p.id} id={`m-${p.id}`}>
                <button type="button" className={focus === p.id ? "row active" : "row"} onClick={() => setFocus(p.id)}>
                  <CategoryIcon category={p.category} />
                  <span className="rowtext"><strong>{p.name}</strong><small>{[p.city, p.country].filter(Boolean).join(", ") || p.address}</small></span>
                </button>
              </li>
            ))}
            {!shown.length && <li className="atlas-empty"><p className="muted">No saved place matches.</p></li>}
          </ul>
        </aside>
        <PlaceMap places={shown} focus={focus} onSelect={pick} />
      </div>
    </div>
  );
}
export default function Page() { return <SignedIn title="Map"><View /></SignedIn>; }
