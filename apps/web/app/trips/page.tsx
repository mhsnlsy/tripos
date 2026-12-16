"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Compass, Plus } from "lucide-react";
import { TripForm, type TripInput } from "../../components/trip-form";
import { Button, EmptyState, ErrorNote, LoadingState, Sheet, SignedIn } from "../../components/ui";
import { api, type Trip } from "../../lib/api";
import { dateRange, plural } from "../../lib/format";

function View() {
  const router = useRouter();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["trips"], queryFn: () => api<{ items: Trip[] }>("/trips") });
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const create = useMutation({
    mutationFn: (t: TripInput) => api<{ id: string }>("/trips", "POST", t),
    onSuccess: (r) => { void qc.invalidateQueries({ queryKey: ["trips"] }); router.push(`/trip?id=${r.id}`); },
  });
  return (
    <div className="stack">
      <div className="page-head"><h1>Trips</h1><Button onClick={() => setOpen(true)}><Plus size={18} /> New</Button></div>
      <ErrorNote error={q.error} />
      {q.isPending && <LoadingState />}
      {q.data?.items.length === 0 && <EmptyState title="Where to next?" body="Give the trip a name and some dates, then fill each day with the places you’ve saved." />}
      <ul className="rows">
        {q.data?.items.map((t) => (
          <li key={t.id}>
            <Link href={`/trip?id=${t.id}`} className="rowlink">
              <span className="thumb"><Compass size={20} strokeWidth={1.6} aria-hidden /></span>
              <span className="rowtext"><strong>{t.title}</strong><small>{dateRange(t.startsOn, t.endsOn)} · {plural(t.placeCount, "place")}</small></span>
              <ChevronRight size={18} aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      {open && <Sheet title="New trip" onClose={close}><TripForm action="Create trip" busy={create.isPending} error={create.error} onSubmit={(t) => create.mutate(t)} /></Sheet>}
    </div>
  );
}
export default function Page() { return <SignedIn title="Trips"><View /></SignedIn>; }
