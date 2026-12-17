"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, CheckCheck, ExternalLink, Info, MapPin, RotateCcw, Search, X } from "lucide-react";
import { CollectionPicker } from "../../components/collection-picker";
import { PlaceMap } from "../../components/place-map";
import { PlaceSearch } from "../../components/place-search";
import { Button, CategoryIcon, ErrorNote, LoadingState, Sheet, SignedIn } from "../../components/ui";
import { api, type Analysis, type Candidate, type PlaceMatch } from "../../lib/api";
import { categoryLabel, mapsPlaceUrl, plural } from "../../lib/format";

/** Where in a shared video a place was found (the apps read videos). Captions and links need no label. */
const evidenceLabel: Record<string, string> = { transcript: "Said in the video", on_screen_text: "On screen in the video" };

const confidence = { high: "Sure", medium: "Likely", low: "Unsure" };
const why: Record<string, string> = {
  no_readable_content: "This app or site didn’t let TripOS read the post. Paste its caption, or just write the places you saw.",
  no_places_found: "TripOS read it, but no place is named. If you know where it is, write the name below.",
  extraction_unavailable: "Place detection is unavailable right now. Your link is saved, so you can try again shortly.",
  unexpected: "Something broke on our side. Your link is saved, so you can try again.",
  demo_examples_only: "The demo only knows its sample places, so it can’t read this one. Try an example on Home, or create an account to use your own links.",
};
const WORKING = ["received", "resolving", "extracting", "matching"];
const stepOf: Record<string, number> = { received: 0, resolving: 0, extracting: 1, matching: 2 };
const platformName: Record<string, string> = { tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube" };

function CandidateCard({ c, match, setMatch, focused, onFocus, refresh }: {
  c: Candidate; match: PlaceMatch | null; setMatch: (m: PlaceMatch) => void; focused: boolean; onFocus: () => void; refresh: () => void;
}) {
  const [sheet, setSheet] = useState<"search" | "matches" | "save" | null>(null);
  const close = useCallback(() => setSheet(null), []);
  const decide = useMutation({
    mutationFn: (body: object) => api(`/candidates/${c.id}`, "POST", body),
    onSuccess: () => { setSheet(null); refresh(); },
  });
  const rejected = c.status === "rejected", saved = c.status === "confirmed";
  const shown = saved && c.place ? c.place : match;
  const where = [shown?.city ?? c.city, shown?.country ?? c.country].filter(Boolean).join(", ");
  return (
    <li id={`c-${c.id}`} className={["place", rejected && "rejected", saved && "saved", focused && "focus"].filter(Boolean).join(" ")}>
      <div className="place-head">
        <CategoryIcon category={shown?.category && shown.category !== "other" ? shown.category : c.category} large />
        <button type="button" className="rowtext" onClick={onFocus} disabled={!shown}>
          <strong>{shown?.name ?? c.name}</strong>
          <small>{categoryLabel[c.category] ?? "Place"}{where ? ` · ${where}` : ""}</small>
        </button>
        {saved ? <span className="pill positive">Saved</span> : !rejected && <span className={`pill ${c.confidenceLevel}`}>{confidence[c.confidenceLevel]}</span>}
      </div>
      {!rejected && c.evidence.slice(0, 2).map((e, i) => (
        <div key={i}>
          {evidenceLabel[e.type] && <span className="meta">{evidenceLabel[e.type]}</span>}
          <p className="evidence">{e.description}</p>
        </div>
      ))}
      {shown ? (
        <p className="address"><MapPin size={13} aria-hidden /><span>{shown.address ?? "On the map"}</span>{shown.name !== c.name && !saved && <span className="faint">· matched from “{c.name}”</span>}</p>
      ) : !rejected && <p className="address"><Info size={13} aria-hidden />Not found on the map yet. Search for it to save it.</p>}
      {!saved && (
        <div className="actions">
          {rejected ? (
            <Button variant="ghost" size="sm" disabled={decide.isPending} onClick={() => decide.mutate({ decision: "restore" })}><RotateCcw size={14} /> Undo</Button>
          ) : (
            <>
              {match
                ? <Button size="sm" disabled={decide.isPending} onClick={() => setSheet("save")}><Check size={14} /> Save</Button>
                : <Button size="sm" onClick={() => setSheet("search")}><Search size={14} /> Find on map</Button>}
              {match && <Button variant="secondary" size="sm" onClick={() => setSheet(c.matches.length > 1 ? "matches" : "search")}>{c.matches.length > 1 ? `Not this one? (${c.matches.length})` : "Correct"}</Button>}
              <span className="spacer" />
              <Button variant="ghost" size="sm" disabled={decide.isPending} onClick={() => decide.mutate({ decision: "reject" })}><X size={14} /> Not a place</Button>
            </>
          )}
        </div>
      )}
      {saved && shown && (
        <div className="actions"><a className="button ghost sm" href={mapsPlaceUrl({ ...shown })} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Google Maps</a></div>
      )}
      {!sheet && <ErrorNote error={decide.error} />}
      {sheet === "matches" && (
        <Sheet title="Which one is it?" onClose={close}>
          <ul className="options">
            {c.matches.map((m) => (
              <li key={m.providerPlaceId}><button type="button" onClick={() => { setMatch(m); close(); }}><CategoryIcon category={m.category} /><span><strong>{m.name}</strong><small>{m.address}</small></span></button></li>
            ))}
          </ul>
          <Button variant="secondary" onClick={() => setSheet("search")}><Search size={15} /> Search for something else</Button>
        </Sheet>
      )}
      {sheet === "search" && (
        <Sheet title="Find the place" onClose={close}>
          <PlaceSearch initial={[c.name, c.city].filter(Boolean).join(", ")} onPick={(m) => { setMatch(m); close(); }} />
        </Sheet>
      )}
      {sheet === "save" && match && (
        <CollectionPicker onClose={close} busy={decide.isPending} error={decide.error}
          onPick={(collectionId) => decide.mutate({ decision: "save", place: match, collectionId })} />
      )}
    </li>
  );
}

function View() {
  const id = useSearchParams().get("id");
  const qc = useQueryClient();
  const key = ["analysis", id];
  const q = useQuery({
    queryKey: key, enabled: !!id,
    queryFn: () => api<Analysis>(`/analyses/${id}/results`),
    refetchInterval: (query) => (["resolving", "extracting", "matching"].includes(query.state.data?.status ?? "") ? 2500 : false),
  });
  const run = useMutation({
    mutationFn: (extraText: string | null) => api<Analysis>(`/analyses/${id}/run`, "POST", { extraText }),
    onSuccess: (data) => { qc.setQueryData(key, data); void qc.invalidateQueries({ queryKey: ["home"] }); },
  });
  const auto = useRef(false);
  const status = q.data?.status;
  const mutate = run.mutate;
  useEffect(() => {
    if (status === "received" && !auto.current) { auto.current = true; mutate(null); }
  }, [status, mutate]);
  const [extra, setExtra] = useState("");
  const [chosen, setChosen] = useState<Record<string, PlaceMatch>>({});
  const [focus, setFocus] = useState<string | null>(null);
  const [bulk, setBulk] = useState(false);
  const [view, setView] = useState<"list" | "map">("list");
  const refresh = useCallback(() => {
    for (const k of [["analysis", id], ["home"], ["collections"], ["collection"], ["places"]]) void qc.invalidateQueries({ queryKey: k });
  }, [qc, id]);
  const closeBulk = useCallback(() => setBulk(false), []);
  const a = q.data;
  const matchOf = (c: Candidate) => chosen[c.id] ?? c.matches[0] ?? null;
  const open = a?.candidates.filter((c) => c.status === "pending" || c.status === "needs_review") ?? [];
  const ready = open.filter((c) => matchOf(c));
  const saveAll = useMutation({
    mutationFn: async (collectionId: string | null) => {
      for (const c of ready) await api(`/candidates/${c.id}`, "POST", { decision: "save", place: matchOf(c), collectionId });
    },
    onSuccess: () => { setBulk(false); refresh(); },
    onError: () => refresh(),
  });

  if (!id) return <div className="page"><p className="muted">Nothing to show.</p></div>;
  if (q.isPending) return <div className="page"><LoadingState /></div>;
  if (q.error) return <div className="page"><ErrorNote error={q.error} /></div>;
  const data = q.data;
  const working = run.isPending || WORKING.includes(data.status);
  const live = data.candidates.filter((c) => c.status !== "rejected");
  const pins = live.flatMap((c) => {
    const p = c.status === "confirmed" && c.place ? c.place : matchOf(c);
    return p && p.latitude !== null ? [{ id: c.id, name: p.name, address: p.address, latitude: p.latitude, longitude: p.longitude }] : [];
  });
  const focusCard = (cid: string) => { setFocus(cid); document.getElementById(`c-${cid}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" }); };
  const source = data.source;
  const step = stepOf[data.status] ?? 0;
  return (
    <div className="page">
      <Link href="/" className="crumb"><ArrowLeft size={14} /> Home</Link>
      <header className="head">
        <div>
          <span className="meta">{source.url ? platformName[source.platform] ?? new URL(source.url).hostname.replace(/^www\./, "") : "Shared text"}{source.author ? ` · ${source.author}` : ""}</span>
          <h1>{working ? "Looking for places…" : live.length ? `${plural(live.length, "place")} found` : "No places yet"}</h1>
          {source.url
            ? <a className="address" href={source.url} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}><ExternalLink size={13} /> <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{source.title || source.url}</span></a>
            : source.text && <p className="muted clamp">{source.text}</p>}
        </div>
        {!!pins.length && !working && (
          <div className="segmented only-narrow" role="tablist">
            {(["list", "map"] as const).map((v) => <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)}>{v === "list" ? "List" : "Map"}</button>)}
          </div>
        )}
      </header>

      {working && !run.error && (
        <div className="progress" role="status">
          <div className="steps">
            {["Reading the post", "Picking out places", "Checking the map"].map((s, i) => <span key={s} className={`step ${i < step ? "done" : i === step ? "now" : ""}`}>{s}</span>)}
          </div>
          <p className="muted" style={{ fontSize: 13 }}>This usually takes 10 to 30 seconds. You can leave this page; the result will be waiting on Home.</p>
        </div>
      )}
      {run.error && <div className="actions"><ErrorNote error={run.error} /><Button variant="secondary" size="sm" onClick={() => run.mutate(null)}>Try again</Button></div>}
      {!working && data.errorCode && <p className="notice"><Info size={15} />{why[data.errorCode] ?? why.unexpected}</p>}
      {!working && data.status === "failed" && <div><Button onClick={() => run.mutate(null)}>Try again</Button></div>}
      {!working && data.status === "needs_input" && (
        <form className="composer" onSubmit={(e) => { e.preventDefault(); if (extra.trim()) run.mutate(extra.trim()); }}>
          <textarea value={extra} onChange={(e) => setExtra(e.target.value)} rows={3} maxLength={10000} placeholder="Paste the caption, or write e.g. “Café de Flore, Paris”" aria-label="Caption or place names" />
          <div className="composer-foot"><span className="spacer" /><Button type="submit" size="sm" disabled={!extra.trim()}>Find places</Button></div>
        </form>
      )}

      {!working && !!data.candidates.length && (
        <div className="split">
          <div className={view === "map" ? "section list-pane hide" : "section list-pane"}>
            {ready.length > 1 && (
              <div className="bulkbar">
                <span><b>{ready.length}</b> places are ready to save</span>
                <Button size="sm" onClick={() => setBulk(true)}><CheckCheck size={14} /> Save all</Button>
              </div>
            )}
            <ul className="places">
              {data.candidates.map((c) => (
                <CandidateCard key={c.id} c={c} match={matchOf(c)} setMatch={(m) => setChosen((s) => ({ ...s, [c.id]: m }))}
                  focused={focus === c.id} onFocus={() => setFocus(c.id)} refresh={refresh} />
              ))}
            </ul>
          </div>
          <div className={view === "map" ? "map-pane show" : "map-pane"}>
            <PlaceMap places={pins} tall focus={focus} onSelect={focusCard} />
          </div>
        </div>
      )}
      {bulk && (
        <CollectionPicker title={`Save ${plural(ready.length, "place")} to`} onClose={closeBulk} busy={saveAll.isPending} error={saveAll.error} onPick={(cid) => saveAll.mutate(cid)} />
      )}
    </div>
  );
}

export default function Page() {
  return <SignedIn title="Places"><Suspense fallback={<div className="page"><LoadingState /></div>}><View /></Suspense></SignedIn>;
}
