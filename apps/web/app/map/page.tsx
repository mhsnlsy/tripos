"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { PlaceMap } from "../../components/place-map";
import { EmptyState, ErrorNote, LoadingState, SignedIn } from "../../components/ui";
import { api, type Place } from "../../lib/api";
import { plural } from "../../lib/format";

function View() {
  const q = useQuery({ queryKey: ["places"], queryFn: () => api<{ items: Place[] }>("/places") });
  return (
    <div className="stack wide">
      <div className="page-head"><h1>Map</h1>{!!q.data?.items.length && <span className="muted">{plural(q.data.items.length, "place")}</span>}</div>
      <ErrorNote error={q.error} />
      {q.isPending && <LoadingState />}
      {q.data && (q.data.items.length
        ? <PlaceMap places={q.data.items} tall />
        : <EmptyState title="Your map is waiting" body="Every place you save appears here."><Link className="button primary" href="/">Find your first place</Link></EmptyState>)}
    </div>
  );
}
export default function Page() { return <SignedIn title="Map"><View /></SignedIn>; }
