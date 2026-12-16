"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, ExternalLink, Quote, RotateCcw, Search } from "lucide-react";
import { CollectionPicker } from "../../components/collection-picker";
import { PlaceSearch } from "../../components/place-search";
import { Button, CategoryIcon, ErrorNote, LoadingState, Sheet, SignedIn } from "../../components/ui";
import { api, type Analysis, type Candidate, type PlaceMatch } from "../../lib/api";
import { categoryLabel, plural } from "../../lib/format";

const confidence = { high: "High confidence", medium: "Medium confidence", low: "Low confidence" };
const why: Record<string, string> = {
  no_readable_content: "This app or site didn’t let us read the post. Paste its caption, or just write the places you saw.",
  no_places_found: "We read it, but no place is named. If you know where it is, write the name below.",
  extraction_unavailable: "Place detection is unavailable right now. Your link is saved, so you can try again shortly.",
  unexpected: "Something broke on our side. Your link is saved, so you can try again.",
};

function CandidateCard({ c, refresh }: { c: Candidate; refresh: () => void }) {
  const [match, setMatch] = useState<PlaceMatch | null>(c.matches[0] ?? null);
  const [sheet, setSheet] = useState<"search" | "matches" | "save" | null>(null);
  const close = useCallback(() => setSheet(null), []);
  const decide = useMutation({
    mutationFn: (body: object) => api(`/candidates/${c.id}`, "POST", body),
    onSuccess: () => { setSheet(null); refresh(); },
  });
  const rejected = c.status === "rejected", saved = c.status === "confirmed";
  const shown = saved && c.place ? c.place : match;
  return (
    <li className={`candidate${rejected ? " rejected" : ""}`}>
      <div className="candidate-head">
        <CategoryIcon category={shown?.category && shown.category !== "other" ? shown.category : c.category} />
        <div className="rowtext">
          <strong>{shown?.name ?? c.name}</strong>
          <small>{categoryLabel[c.category] ?? "Place"}{(shown?.city ?? c.city) ? ` · ${shown?.city ?? c.city}` : ""}{(shown?.country ?? c.country) ? `, ${shown?.country ?? c.country}` : ""}</small>
        </div>
        <span className={`badge ${saved ? "saved" : c.confidenceLevel}`}>{saved ? "Saved" : confidence[c.confidenceLevel]}</span>
      </div>
      {c.evidence.map((e, i) => <blockquote key={i}><Quote size={14} aria-hidden /> {e.description}</blockquote>)}
      {shown ? <p className="address muted">{shown.address}</p> : !rejected && <p className="address muted">We couldn’t find this on the map yet.</p>}
      {!saved && (
        <div className="actions">
          {rejected ? (
            <Button variant="quiet" disabled={decide.isPending} onClick={() => decide.mutate({ decision: "restore" })}><RotateCcw size={17} /> Undo</Button>
          ) : (
            <>
              {match
                ? <Button disabled={decide.isPending} onClick={() => setSheet("save")}><Check size={18} /> Confirm & save</Button>
                : <Button onClick={() => setSheet("search")}><Search size={17} /> Find on map</Button>}
              {match && <Button variant="quiet" onClick={() => setSheet(c.matches.length > 1 ? "matches" : "search")}>{c.matches.length > 1 ? "Other matches" : "Correct"}</Button>}
              <Button variant="quiet" disabled={decide.isPending} onClick={() => decide.mutate({ decision: "reject" })}>Reject</Button>
            </>
          )}
        </div>
      )}
      {!sheet && <ErrorNote error={decide.error} />}
      {sheet === "matches" && (
        <Sheet title="Which one is it?" onClose={close}>
          <ul className="options">
            {c.matches.map((m) => (
              <li key={m.providerPlaceId}><button type="button" onClick={() => { setMatch(m); close(); }}><CategoryIcon category={m.category} /><span><strong>{m.name}</strong><small>{m.address}</small></span></button></li>
            ))}
          </ul>
          <Button variant="quiet" onClick={() => setSheet("search")}><Search size={17} /> Search for something else</Button>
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
    refetchInterval: (query) => (["resolving", "extracting", "matching"].includes(query.state.data?.status ?? "") ? 3000 : false),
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
  const refresh = useCallback(() => {
    for (const k of [["analysis", id], ["home"], ["collections"], ["collection"], ["places"]]) void qc.invalidateQueries({ queryKey: k });
  }, [qc, id]);

  if (!id) return <p className="muted">Nothing to show.</p>;
  if (q.isPending) return <LoadingState />;
  if (q.error) return <ErrorNote error={q.error} />;
  const a = q.data;
  const working = run.isPending || ["received", "resolving", "extracting", "matching"].includes(a.status);
  const open = a.candidates.filter((c) => c.status !== "rejected");
  return (
    <div className="stack">
      <Link href="/" className="back"><ArrowLeft size={18} /> Home</Link>
      <header>
        <div className="eyebrow">{a.source.platform === "other" ? "Shared with TripOS" : `From ${a.source.platform}`}</div>
        <h1 className="smaller">{working ? "Looking for places…" : open.length ? `${plural(open.length, "place")} found` : "No places yet"}</h1>
        {(a.source.title || a.source.url) && (
          a.source.url
            ? <a className="source" href={a.source.url} target="_blank" rel="noreferrer">{a.source.title || a.source.url} <ExternalLink size={14} /></a>
            : <p className="muted">{a.source.title}</p>
        )}
        {!a.source.url && a.source.text && <p className="muted clamp">{a.source.text}</p>}
      </header>
      {working && !run.error && (
        <div className="working" role="status">
          <span className="pulse" />
          <p className="muted">Reading the post, picking out place names and checking them against the map. This usually takes 10 to 30 seconds.</p>
        </div>
      )}
      {run.error && <><ErrorNote error={run.error} /><div><Button variant="quiet" onClick={() => run.mutate(null)}>Try again</Button></div></>}
      {!working && a.errorCode && <p className="notice">{why[a.errorCode] ?? why.unexpected}</p>}
      {!working && a.status === "failed" && <div><Button onClick={() => run.mutate(null)}>Try again</Button></div>}
      {!working && a.status === "needs_input" && (
        <form className="capture" onSubmit={(e) => { e.preventDefault(); if (extra.trim()) run.mutate(extra.trim()); }}>
          <textarea value={extra} onChange={(e) => setExtra(e.target.value)} rows={4} maxLength={10000} placeholder="Paste the caption, or write e.g. “Café de Flore, Paris”" aria-label="Caption or place names" />
          <div className="capture-foot"><span /><Button type="submit" disabled={!extra.trim()}>Find places</Button></div>
        </form>
      )}
      {!working && !!a.candidates.length && (
        <ul className="candidates">{a.candidates.map((c) => <CandidateCard key={c.id} c={c} refresh={refresh} />)}</ul>
      )}
    </div>
  );
}

export default function Page() {
  return <SignedIn title="Places"><Suspense fallback={<LoadingState />}><View /></Suspense></SignedIn>;
}
