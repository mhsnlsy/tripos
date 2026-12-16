"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Route } from "lucide-react";
import { TripForm, type TripInput } from "../../components/trip-form";
import { Button, EmptyState, ErrorNote, LoadingState, Sheet, SignedIn } from "../../components/ui";
import { api, type Trip } from "../../lib/api";
import { dateParts, dateRange, plural, tripTiming } from "../../lib/format";

function TripTile({ t }: { t: Trip }) {
  const timing = tripTiming(t.startsOn, t.endsOn);
  const d = t.startsOn ? dateParts(t.startsOn) : null;
  return (
    <Link href={`/trip?id=${t.id}`} className="tile">
      <div className="tile-top">
        <span className={d ? "datebox" : "datebox none"}><span>{d?.month ?? "—"}</span><span>{d?.day ?? "?"}</span></span>
        {timing.state !== "undated" && <span className={timing.state === "now" ? "pill accent" : "pill plain"}>{timing.label}</span>}
      </div>
      <div style={{ display: "grid", gap: 3 }}>
        <h3>{t.title}</h3>
        <span className="meta">{[t.destination, dateRange(t.startsOn, t.endsOn)].filter(Boolean).join(" · ")}</span>
        <span className="meta">{plural(t.placeCount, "place")}</span>
      </div>
    </Link>
  );
}

function View() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["trips"], queryFn: () => api<{ items: Trip[] }>("/trips") });
  const [open, setOpen] = useState(false);
  useEffect(() => { if (params.get("new")) setOpen(true); }, [params]);
  const close = useCallback(() => { setOpen(false); if (params.get("new")) router.replace("/trips"); }, [params, router]);
  const create = useMutation({
    mutationFn: (t: TripInput) => api<{ id: string }>("/trips", "POST", t),
    onSuccess: (r) => { void qc.invalidateQueries({ queryKey: ["trips"] }); router.push(`/trip?id=${r.id}`); },
  });
  const items = q.data?.items ?? [];
  const past = items.filter((t) => tripTiming(t.startsOn, t.endsOn).state === "past");
  const ahead = items.filter((t) => !past.includes(t));
  return (
    <div className="page">
      <header className="head">
        <div>
          <h1>Trips</h1>
          {!!items.length && <span className="meta">{plural(ahead.length, "trip")} ahead{past.length ? ` · ${past.length} past` : ""}</span>}
        </div>
        <div className="head-actions"><Button onClick={() => setOpen(true)}><Plus size={15} /> New trip</Button></div>
      </header>
      <ErrorNote error={q.error} />
      {q.isPending && <LoadingState rows={4} />}
      {q.data && !items.length && (
        <EmptyState icon={Route} title="Plan a trip from places you’ve saved" body="Give it a name and dates, then put saved places on each day. TripOS draws the route for you.">
          <Button onClick={() => setOpen(true)}><Plus size={15} /> New trip</Button>
        </EmptyState>
      )}
      {!!items.length && (
        <section className="section">
          <div className="section-head"><h2>Coming up</h2></div>
          <ul className="tiles">
            {ahead.map((t) => <li key={t.id} style={{ display: "grid" }}><TripTile t={t} /></li>)}
            <li style={{ display: "grid" }}><button type="button" className="tile new" onClick={() => setOpen(true)}><Plus size={18} /> New trip</button></li>
          </ul>
        </section>
      )}
      {!!past.length && (
        <section className="section">
          <div className="section-head"><h2>Past</h2></div>
          <ul className="tiles">{past.map((t) => <li key={t.id} style={{ display: "grid" }}><TripTile t={t} /></li>)}</ul>
        </section>
      )}
      {open && <Sheet title="New trip" onClose={close}><TripForm action="Create trip" busy={create.isPending} error={create.error} onSubmit={(t) => create.mutate(t)} /></Sheet>}
    </div>
  );
}
export default function Page() {
  return <SignedIn title="Trips"><Suspense fallback={<div className="page"><LoadingState /></div>}><View /></Suspense></SignedIn>;
}
