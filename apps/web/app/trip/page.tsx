"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowLeft, ArrowUp, Pencil, Plus, Search, StickyNote, Trash2, X } from "lucide-react";
import { PlaceMap } from "../../components/place-map";
import { PlaceSearch } from "../../components/place-search";
import { TripForm, type TripInput } from "../../components/trip-form";
import { Button, CategoryIcon, EmptyState, ErrorNote, LoadingState, Sheet, SignedIn } from "../../components/ui";
import { api, type Place, type PlaceMatch, type TripDetail } from "../../lib/api";
import { dateRange, shortDate } from "../../lib/format";

type Item = TripDetail["days"][number]["places"][number];

function View() {
  const id = useSearchParams().get("id");
  const router = useRouter();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["trip", id], enabled: !!id, queryFn: () => api<TripDetail>(`/trips/${id}`) });
  const saved = useQuery({ queryKey: ["places"], queryFn: () => api<{ items: Place[] }>("/places") });
  const [dayIndex, setDayIndex] = useState(0);
  const [sheet, setSheet] = useState<"add" | "search" | "edit" | "delete" | { note: Item } | null>(null);
  const [note, setNote] = useState("");
  const [map, setMap] = useState(false);
  const close = useCallback(() => setSheet(null), []);
  const act = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => {
      setSheet(null);
      for (const k of ["trip", "trips", "places", "collections", "collection", "home"]) void qc.invalidateQueries({ queryKey: [k] });
    },
  });
  if (!id) return <p className="muted">Nothing to show.</p>;
  if (q.isPending) return <LoadingState />;
  if (q.error) return <ErrorNote error={q.error} />;
  const t = q.data;
  const day = t.days[Math.min(dayIndex, t.days.length - 1)];
  const open = (s: typeof sheet) => { act.reset(); setSheet(s); };
  const item = (i: Item, action: string, value?: string) => act.mutate(() => api(`/trip-items/${i.itemId}`, "PATCH", { action, note: value ?? null }));
  const addSaved = (placeId: string) => act.mutate(() => api(`/trip-days/${day!.id}/places`, "POST", { placeId }));
  const addFound = (m: PlaceMatch) => act.mutate(async () => {
    const r = await api<{ placeId: string }>("/places", "POST", { place: m });
    await api(`/trip-days/${day!.id}/places`, "POST", { placeId: r.placeId });
  });
  return (
    <div className="stack">
      <Link href="/trips" className="back"><ArrowLeft size={18} /> Trips</Link>
      <header>
        <div className="eyebrow">{dateRange(t.startsOn, t.endsOn)}{t.destination ? ` · ${t.destination}` : ""}</div>
        <div className="page-head">
          <h1 className="smaller">{t.title}</h1>
          <div className="icons">
            <button type="button" className="icon-btn" aria-label="Edit trip" onClick={() => open("edit")}><Pencil size={19} /></button>
            <button type="button" className="icon-btn" aria-label="Delete trip" onClick={() => open("delete")}><Trash2 size={19} /></button>
          </div>
        </div>
        {t.notes && <p className="muted pre">{t.notes}</p>}
      </header>
      <div className="days" role="tablist">
        {t.days.map((d, i) => (
          <button key={d.id} type="button" role="tab" aria-selected={d.id === day?.id} onClick={() => setDayIndex(i)}>
            <span>Day {d.number}</span><small>{d.date ? shortDate(d.date) : `${d.places.length} stops`}</small>
          </button>
        ))}
        <button type="button" className="add-day" aria-label="Add a day" disabled={act.isPending} onClick={() => act.mutate(() => api(`/trips/${id}/days`, "POST"))}><Plus size={20} /></button>
      </div>
      {day && (
        <>
          <div className="toolbar">
            <div className="tabs" role="tablist">
              <button type="button" role="tab" aria-selected={!map} onClick={() => setMap(false)}>Plan</button>
              <button type="button" role="tab" aria-selected={map} onClick={() => setMap(true)}>Map</button>
            </div>
            <Button onClick={() => open("add")}><Plus size={18} /> Add place</Button>
          </div>
          {!sheet && <ErrorNote error={act.error} />}
          {!day.places.length ? <EmptyState title={`Day ${day.number} is open`} body="Add places you’ve saved, or search for a new one." />
            : map ? <PlaceMap places={day.places} tall /> : (
            <ol className="timeline">
              {day.places.map((p, i) => (
                <li key={p.itemId} className="candidate">
                  <div className="candidate-head">
                    <span className="stop">{i + 1}</span>
                    <div className="rowtext"><strong>{p.name}</strong><small>{p.address}</small></div>
                  </div>
                  {p.note && <blockquote>{p.note}</blockquote>}
                  <div className="actions compact">
                    <button type="button" className="icon-btn" aria-label={`Move ${p.name} up`} disabled={i === 0 || act.isPending} onClick={() => item(p, "up")}><ArrowUp size={19} /></button>
                    <button type="button" className="icon-btn" aria-label={`Move ${p.name} down`} disabled={i === day.places.length - 1 || act.isPending} onClick={() => item(p, "down")}><ArrowDown size={19} /></button>
                    <button type="button" className="icon-btn" aria-label={`Note for ${p.name}`} onClick={() => { setNote(p.note ?? ""); open({ note: p }); }}><StickyNote size={19} /></button>
                    <button type="button" className="icon-btn" aria-label={`Remove ${p.name} from this day`} disabled={act.isPending} onClick={() => item(p, "remove")}><X size={19} /></button>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
      {sheet === "add" && (
        <Sheet title={`Add to day ${day?.number}`} onClose={close}>
          {saved.isPending ? <LoadingState /> : (
            <ul className="options">
              {saved.data?.items.filter((p) => !day?.places.some((x) => x.id === p.id)).map((p) => (
                <li key={p.id}><button type="button" disabled={act.isPending} onClick={() => addSaved(p.id)}><CategoryIcon category={p.category} /><span><strong>{p.name}</strong><small>{p.address}</small></span></button></li>
              ))}
            </ul>
          )}
          {saved.data?.items.length === 0 && <p className="muted">You haven’t saved any places yet.</p>}
          <Button variant="quiet" onClick={() => open("search")}><Search size={17} /> Search for a new place</Button>
          <ErrorNote error={act.error ?? saved.error} />
        </Sheet>
      )}
      {sheet === "search" && (
        <Sheet title="Find a place" onClose={close}><PlaceSearch onPick={addFound} /><ErrorNote error={act.error} /></Sheet>
      )}
      {sheet === "edit" && (
        <Sheet title="Edit trip" onClose={close}>
          <TripForm action="Save trip" busy={act.isPending} error={act.error}
            initial={{ title: t.title, destination: t.destination, startsOn: t.startsOn, endsOn: t.endsOn, notes: t.notes }}
            onSubmit={(v: TripInput) => act.mutate(() => api(`/trips/${id}`, "PUT", v))} />
        </Sheet>
      )}
      {sheet === "delete" && (
        <Sheet title={`Delete “${t.title}”?`} onClose={close}>
          <p className="muted">The trip and its day plans will be deleted. Your saved places stay. This can’t be undone.</p>
          <div className="actions">
            <Button variant="danger" disabled={act.isPending} onClick={() => act.mutate(async () => { await api(`/trips/${id}`, "DELETE"); router.replace("/trips"); })}>Delete trip</Button>
            <Button variant="quiet" onClick={close}>Keep it</Button>
          </div>
          <ErrorNote error={act.error} />
        </Sheet>
      )}
      {sheet && typeof sheet === "object" && (
        <Sheet title={sheet.note.name} onClose={close}>
          <form className="form" onSubmit={(e) => { e.preventDefault(); item(sheet.note, "note", note); }}>
            <textarea className="field" rows={4} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="Booked for 20:00, ask for the terrace…" aria-label="Note" autoFocus />
            <Button type="submit" disabled={act.isPending}>Save note</Button>
            <ErrorNote error={act.error} />
          </form>
        </Sheet>
      )}
    </div>
  );
}
export default function Page() {
  return <SignedIn title="Trip"><Suspense fallback={<LoadingState />}><View /></Suspense></SignedIn>;
}
