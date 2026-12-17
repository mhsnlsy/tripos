"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowLeft, ArrowUp, CalendarDays, Navigation, Pencil, Plus, Search, StickyNote, Trash2, X } from "lucide-react";
import { PlaceMap } from "../../components/place-map";
import { PlaceSearch } from "../../components/place-search";
import { ShareButton, ShareSheet } from "../../components/share";
import { TripForm, type TripInput } from "../../components/trip-form";
import { Button, CategoryIcon, EmptyState, ErrorNote, LoadingState, Sheet, SignedIn, TextField } from "../../components/ui";
import { api, type Place, type PlaceMatch, type TripDetail } from "../../lib/api";
import { categoryLabel, dateParts, dateRange, mapsRouteUrl, plural, tripTiming } from "../../lib/format";

type Item = TripDetail["days"][number]["places"][number];

function View() {
  const id = useSearchParams().get("id");
  const router = useRouter();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["trip", id], enabled: !!id, queryFn: () => api<TripDetail>(`/trips/${id}`) });
  const saved = useQuery({ queryKey: ["places"], queryFn: () => api<{ items: Place[] }>("/places") });
  const [dayIndex, setDayIndex] = useState(0);
  const [sheet, setSheet] = useState<"add" | "search" | "edit" | "delete" | "share" | { note: Item } | null>(null);
  const [note, setNote] = useState("");
  const [filter, setFilter] = useState("");
  const [view, setView] = useState<"plan" | "map">("plan");
  const [focus, setFocus] = useState<string | null>(null);
  const close = useCallback(() => setSheet(null), []);
  const act = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => {
      setSheet(null);
      for (const k of ["trip", "trips", "places", "collections", "collection", "home"]) void qc.invalidateQueries({ queryKey: [k] });
    },
  });
  if (!id) return <div className="page"><p className="muted">Nothing to show.</p></div>;
  if (q.isPending) return <div className="page"><LoadingState /></div>;
  if (q.error) return <div className="page"><ErrorNote error={q.error} /></div>;
  const t = q.data;
  const day = t.days[Math.min(dayIndex, t.days.length - 1)];
  const open = (s: typeof sheet) => { act.reset(); setFilter(""); setSheet(s); };
  const item = (i: Item, action: string, value?: string) => act.mutate(() => api(`/trip-items/${i.itemId}`, "PATCH", { action, note: value ?? null }));
  const addSaved = (placeId: string) => act.mutate(() => api(`/trip-days/${day!.id}/places`, "POST", { placeId }));
  const addFound = (m: PlaceMatch) => act.mutate(async () => {
    const r = await api<{ placeId: string }>("/places", "POST", { place: m });
    await api(`/trip-days/${day!.id}/places`, "POST", { placeId: r.placeId });
  });
  const timing = tripTiming(t.startsOn, t.endsOn);
  const stops = day?.places ?? [];
  const route = mapsRouteUrl(stops);
  const needle = filter.trim().toLocaleLowerCase();
  const options = (saved.data?.items ?? []).filter((p) => !stops.some((x) => x.id === p.id)
    && (!needle || [p.name, p.city, p.address].some((v) => v?.toLocaleLowerCase().includes(needle))));
  const pins = stops.map((p) => ({ ...p, id: p.itemId }));
  const pick = (iid: string) => { setFocus(iid); document.getElementById(`s-${iid}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" }); };
  return (
    <div className="page">
      <Link href="/trips" className="crumb"><ArrowLeft size={14} /> Trips</Link>
      <header className="head">
        <div>
          <span className="meta">{[t.destination, dateRange(t.startsOn, t.endsOn), timing.state !== "undated" && timing.label].filter(Boolean).join(" · ")}</span>
          <h1>{t.title}</h1>
          {t.notes && <p className="muted pre">{t.notes}</p>}
        </div>
        <div className="head-actions">
          <ShareButton kind="trip" id={t.id} onClick={() => open("share")} />
          <button type="button" className="icon-btn bordered" aria-label="Edit trip" title="Edit" onClick={() => open("edit")}><Pencil size={15} /></button>
          <button type="button" className="icon-btn bordered" aria-label="Delete trip" title="Delete" onClick={() => open("delete")}><Trash2 size={15} /></button>
        </div>
      </header>
      <div className="days" role="tablist" aria-label="Days">
        {t.days.map((d, i) => {
          const parts = d.date ? dateParts(d.date) : null;
          return (
            <button key={d.id} type="button" role="tab" aria-selected={d.id === day?.id} onClick={() => { setDayIndex(i); setFocus(null); }}>
              <span>Day {d.number}</span><small>{parts ? `${parts.weekday} ${parts.day} ${parts.month.toLowerCase()}` : plural(d.places.length, "stop")}</small>
            </button>
          );
        })}
        <button type="button" className="add-day" aria-label="Add a day" title="Add a day" disabled={act.isPending} onClick={() => act.mutate(() => api(`/trips/${id}/days`, "POST"))}><Plus size={16} /></button>
      </div>
      {day && (
        <section className="section">
          <div className="section-head">
            <h2>Day {day.number} <span className="meta" style={{ marginLeft: 6 }}>{plural(stops.length, "stop")}</span></h2>
            <div className="head-actions">
              {stops.length > 0 && (
                <div className="segmented only-narrow" role="tablist">
                  {(["plan", "map"] as const).map((v) => <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)}>{v === "plan" ? "Plan" : "Map"}</button>)}
                </div>
              )}
              {route && <a className="button secondary sm" href={route} target="_blank" rel="noreferrer"><Navigation size={13} /> Directions</a>}
              <Button size="sm" onClick={() => open("add")}><Plus size={14} /> Add stop</Button>
            </div>
          </div>
          {!sheet && <ErrorNote error={act.error} />}
          {!stops.length ? (
            <EmptyState icon={CalendarDays} title={`Nothing planned for day ${day.number}`} body="Pick from places you’ve saved, or search for a new one. Stops show up in order on the map.">
              <Button onClick={() => open("add")}><Plus size={15} /> Add a stop</Button>
            </EmptyState>
          ) : (
            <div className="split">
              <ol className={view === "map" ? "timeline list-pane hide" : "timeline list-pane"}>
                {stops.map((p, i) => (
                  <li key={p.itemId} id={`s-${p.itemId}`} className="stop-row">
                    <span className="stop">{i + 1}</span>
                    <div className={focus === p.itemId ? "place focus" : "place"}>
                      <div className="place-head">
                        <button type="button" className="rowtext" onClick={() => setFocus(p.itemId)} disabled={p.latitude === null}>
                          <strong>{p.name}</strong><small>{categoryLabel[p.category] ?? "Place"}{p.address ? ` · ${p.address}` : ""}</small>
                        </button>
                        <div className="row-end reveal">
                          <button type="button" className="icon-btn" aria-label={`Move ${p.name} up`} title="Move up" disabled={i === 0 || act.isPending} onClick={() => item(p, "up")}><ArrowUp size={15} /></button>
                          <button type="button" className="icon-btn" aria-label={`Move ${p.name} down`} title="Move down" disabled={i === stops.length - 1 || act.isPending} onClick={() => item(p, "down")}><ArrowDown size={15} /></button>
                          <button type="button" className="icon-btn" aria-label={`Note for ${p.name}`} title="Note" onClick={() => { setNote(p.note ?? ""); open({ note: p }); }}><StickyNote size={15} /></button>
                          <button type="button" className="icon-btn" aria-label={`Remove ${p.name} from this day`} title="Remove" disabled={act.isPending} onClick={() => item(p, "remove")}><X size={15} /></button>
                        </div>
                      </div>
                      {p.note && <p className="note">{p.note}</p>}
                    </div>
                  </li>
                ))}
              </ol>
              <div className={view === "map" ? "map-pane show" : "map-pane"}>
                <PlaceMap places={pins} tall numbered focus={focus} onSelect={pick} />
              </div>
            </div>
          )}
        </section>
      )}
      {sheet === "add" && (
        <Sheet title={`Add to day ${day?.number}`} onClose={close}>
          {!!saved.data?.items.length && <TextField value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter saved places" aria-label="Filter saved places" autoFocus />}
          {saved.isPending ? <LoadingState /> : (
            <ul className="options">
              {options.map((p) => (
                <li key={p.id}><button type="button" disabled={act.isPending} onClick={() => addSaved(p.id)}><CategoryIcon category={p.category} /><span><strong>{p.name}</strong><small>{[p.city, p.address].filter(Boolean).join(" · ")}</small></span></button></li>
              ))}
            </ul>
          )}
          {saved.data?.items.length === 0 && <p className="muted">You haven’t saved any places yet.</p>}
          {!!saved.data?.items.length && !options.length && <p className="muted">No saved place matches.</p>}
          <Button variant="secondary" onClick={() => setSheet("search")}><Search size={15} /> Search for a new place</Button>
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
      {sheet === "share" && <ShareSheet kind="trip" id={t.id} title={t.title} onClose={close} />}
      {sheet === "delete" && (
        <Sheet title={`Delete “${t.title}”?`} onClose={close}>
          <p className="muted">The trip and its day plans will be deleted. Your saved places stay. This can’t be undone.</p>
          <div className="actions">
            <Button variant="danger" disabled={act.isPending} onClick={() => act.mutate(async () => { await api(`/trips/${id}`, "DELETE"); router.replace("/trips"); })}>Delete trip</Button>
            <Button variant="ghost" onClick={close}>Keep it</Button>
          </div>
          <ErrorNote error={act.error} />
        </Sheet>
      )}
      {sheet && typeof sheet === "object" && (
        <Sheet title={sheet.note.name} onClose={close}>
          <form className="form" onSubmit={(e) => { e.preventDefault(); item(sheet.note, "note", note); }}>
            <textarea className="field" rows={4} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="Booked for 20:00, ask for the terrace…" aria-label="Note" autoFocus />
            <Button type="submit" size="lg" disabled={act.isPending}>Save note</Button>
            <ErrorNote error={act.error} />
          </form>
        </Sheet>
      )}
    </div>
  );
}
export default function Page() {
  return <SignedIn title="Trip"><Suspense fallback={<div className="page"><LoadingState /></div>}><View /></Suspense></SignedIn>;
}
