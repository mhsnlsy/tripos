"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Eye, Link2Off, Navigation } from "lucide-react";
import { Logo } from "../../components/brand";
import { PlaceMap } from "../../components/place-map";
import { CategoryIcon, EmptyState, ErrorNote, LoadingState } from "../../components/ui";
import { getShared, type Shared, type SharedPlace } from "../../lib/api";
import { categoryLabel, dateParts, dateRange, mapsPlaceUrl, mapsRouteUrl, plural } from "../../lib/format";

/** A trip or collection opened from its owner's share link: read-only, no account needed. */
function View() {
  const token = useSearchParams().get("t") ?? "";
  const q = useQuery({ queryKey: ["shared", token], enabled: !!token, retry: 1, queryFn: () => getShared(token) });
  useEffect(() => { if (q.data) document.title = `${q.data.title} · TripOS`; }, [q.data]);
  return (
    <>
      <div className="public-bar">
        <Link href="/" className="logo"><Logo /></Link>
        <span className="pill plain"><Eye size={12} aria-hidden /> View only</span>
        <Link className="button secondary sm" href="/">What is TripOS?</Link>
      </div>
      <div className="page">
        {!token || q.data === null ? (
          <EmptyState icon={Link2Off} title="This link isn’t active" body="Its owner may have turned sharing off. Ask them to send the link again." />
        ) : q.isPending ? <LoadingState /> : q.error ? <ErrorNote error={q.error} /> : (
          <>
            {q.data.kind === "trip" ? <SharedTrip trip={q.data} /> : <SharedCollection collection={q.data} />}
            <div className="public-cta">
              <p><strong>Plan your own trips with TripOS</strong>Save places you see online, check them on the map and turn them into a day-by-day plan.</p>
              <Link className="button primary" href="/">Get started</Link>
            </div>
          </>
        )}
      </div>
    </>
  );
}

type Trip = Extract<Shared, { kind: "trip" }>;
type Collection = Extract<Shared, { kind: "collection" }>;
const pins = (places: SharedPlace[]) => places.map((p, i) => ({ ...p, id: String(i) }));

function SharedTrip({ trip }: { trip: Trip }) {
  const [dayIndex, setDayIndex] = useState(() => Math.max(0, trip.days.findIndex((d) => d.places.length > 0)));
  const [view, setView] = useState<"plan" | "map">("plan");
  const [focus, setFocus] = useState<string | null>(null);
  const day = trip.days[Math.min(dayIndex, trip.days.length - 1)];
  const stops = day?.places ?? [];
  const route = mapsRouteUrl(stops);
  const total = trip.days.reduce((n, d) => n + d.places.length, 0);
  const pick = (i: string) => { setFocus(i); document.getElementById(`s-${i}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" }); };
  return (
    <>
      <header className="head">
        <div>
          <span className="meta">{[trip.destination, dateRange(trip.startsOn, trip.endsOn), plural(trip.days.length, "day"), plural(total, "stop")].filter(Boolean).join(" · ")}</span>
          <h1>{trip.title}</h1>
        </div>
      </header>
      {trip.days.length > 1 && (
        <div className="days" role="tablist" aria-label="Days">
          {trip.days.map((d, i) => {
            const parts = d.date ? dateParts(d.date) : null;
            return (
              <button key={d.number} type="button" role="tab" aria-selected={i === dayIndex} onClick={() => { setDayIndex(i); setFocus(null); }}>
                <span>Day {d.number}</span><small>{parts ? `${parts.weekday} ${parts.day} ${parts.month.toLowerCase()}` : plural(d.places.length, "stop")}</small>
              </button>
            );
          })}
        </div>
      )}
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
            </div>
          </div>
          {!stops.length ? (
            <p className="muted">Nothing planned for this day yet.</p>
          ) : (
            <div className="split">
              <ol className={view === "map" ? "timeline list-pane hide" : "timeline list-pane"}>
                {stops.map((p, i) => (
                  <li key={i} id={`s-${i}`} className="stop-row">
                    <span className="stop">{i + 1}</span>
                    <div className={focus === String(i) ? "place focus" : "place"}>
                      <div className="place-head">
                        <button type="button" className="rowtext" onClick={() => setFocus(String(i))} disabled={p.latitude === null}>
                          <strong>{p.name}</strong><small>{categoryLabel[p.category] ?? "Place"}{p.address ? ` · ${p.address}` : ""}</small>
                        </button>
                      </div>
                      {p.note && <p className="note">{p.note}</p>}
                    </div>
                  </li>
                ))}
              </ol>
              <div className={view === "map" ? "map-pane show" : "map-pane"}>
                <PlaceMap places={pins(stops)} tall numbered focus={focus} onSelect={pick} />
              </div>
            </div>
          )}
        </section>
      )}
    </>
  );
}

function SharedCollection({ collection: c }: { collection: Collection }) {
  const [view, setView] = useState<"list" | "map">("list");
  const [focus, setFocus] = useState<string | null>(null);
  const cities = [...new Set(c.places.map((p) => p.city).filter(Boolean))];
  const pick = (i: string) => { setFocus(i); document.getElementById(`p-${i}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" }); };
  return (
    <>
      <header className="head">
        <div>
          <span className="meta">{plural(c.places.length, "place")}{cities.length ? ` · ${cities.slice(0, 3).join(", ")}${cities.length > 3 ? ` +${cities.length - 3}` : ""}` : ""}</span>
          <h1>{c.title}</h1>
          {c.description && <p className="muted">{c.description}</p>}
        </div>
        {!!c.places.length && (
          <div className="head-actions">
            <div className="segmented only-narrow" role="tablist">
              {(["list", "map"] as const).map((v) => <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)}>{v === "list" ? "List" : "Map"}</button>)}
            </div>
          </div>
        )}
      </header>
      {!c.places.length ? <p className="muted">No places in this collection yet.</p> : (
        <div className="split">
          <ul className={view === "map" ? "places list-pane hide" : "places list-pane"}>
            {c.places.map((p, i) => (
              <li key={i} id={`p-${i}`} className={focus === String(i) ? "place focus" : "place"}>
                <div className="place-head">
                  <CategoryIcon category={p.category} large />
                  <button type="button" className="rowtext" onClick={() => setFocus(String(i))} disabled={p.latitude === null}>
                    <strong>{p.name}</strong>
                    <small>{categoryLabel[p.category] ?? "Place"}{p.city ? ` · ${p.city}` : ""}</small>
                  </button>
                  {p.latitude !== null && (
                    <a className="icon-btn" href={mapsPlaceUrl(p)} target="_blank" rel="noreferrer" aria-label={`Open ${p.name} in Google Maps`} title="Open in Google Maps"><Navigation size={15} /></a>
                  )}
                </div>
                {p.note && <p className="note">{p.note}</p>}
              </li>
            ))}
          </ul>
          <div className={view === "map" ? "map-pane show" : "map-pane"}>
            <PlaceMap places={pins(c.places)} tall focus={focus} onSelect={pick} />
          </div>
        </div>
      )}
    </>
  );
}

export default function Page() {
  return <Suspense fallback={<div className="page"><LoadingState /></div>}><View /></Suspense>;
}
