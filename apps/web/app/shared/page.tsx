"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Eye, Link2Off, Navigation } from "lucide-react";
import { Logo } from "../../components/brand";
import { PlaceMap } from "../../components/place-map";
import { EmptyState, ErrorNote, LoadingState } from "../../components/ui";
import { getShared, type Shared, type SharedPlace } from "../../lib/api";
import { legText, splitProgrammes, splitTime } from "../../lib/guide";
import { categoryLabel, dateParts, dateRange, directionsUrl, mapsRouteUrl, plural } from "../../lib/format";

/** A trip or collection opened from its owner's share link: read-only, no account needed. */
function View() {
  const token = useSearchParams().get("t") ?? "";
  const q = useQuery({ queryKey: ["shared", token], enabled: !!token, retry: 1, queryFn: () => getShared(token) });
  useEffect(() => { if (q.data) document.title = q.data.kind === "trip" ? `${q.data.title} · TripOS` : q.data.title; }, [q.data]);
  if (q.data?.kind === "collection") return <div className="page guide"><SharedCollection collection={q.data} /></div>;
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
            <SharedTrip trip={q.data} />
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

/** One tab of a guest map: a day-by-day programme, or every place. */
interface GuideView { label: string; days: SharedPlace[][] }

/** A map someone made for a guest, such as a guide after a tour: their title and notes, a numbered map that stays in
 *  view while the list scrolls, and directions in the phone's own maps app. Share links of the owner's trips written
 *  in the collection's description open as programmes ("1 day", "2 days") ahead of the full list. */
function SharedCollection({ collection: c }: { collection: Collection }) {
  const { text, tokens } = splitProgrammes(c.description);
  const trips = useQueries({ queries: tokens.map((t) => ({ queryKey: ["shared", t], retry: 1, queryFn: () => getShared(t) })) });
  const [tab, setTab] = useState(0);
  if (trips.some((t) => t.isPending)) return <LoadingState />;
  const views: GuideView[] = trips.flatMap(({ data: t }) => {
    const days = t?.kind === "trip" ? t.days.map((d) => d.places).filter((d) => d.length) : [];
    return days.length ? [{ label: plural(days.length, "day"), days }] : [];
  });
  views.push({ label: "All places", days: [c.places] });
  const view = views[Math.min(tab, views.length - 1)]!;
  return (
    <>
      <header className="guide-head">
        <h1>{c.title}</h1>
        {text && <p>{text}</p>}
      </header>
      {views.length > 1 && (
        <div className="segmented guide-tabs" role="tablist" aria-label="Programmes">
          {views.map((v, i) => <button key={i} type="button" role="tab" aria-selected={v === view} onClick={() => setTab(i)}>{v.label}</button>)}
        </div>
      )}
      {!view.days.some((d) => d.length) ? <p className="muted">No places on this map yet.</p>
        : <GuidePlaces key={views.indexOf(view)} days={view.days} programme={view !== views[views.length - 1]} />}
      <footer className="guide-foot"><Link href="/">Made with TripOS</Link></footer>
    </>
  );
}

function GuidePlaces({ days, programme }: { days: SharedPlace[][]; programme: boolean }) {
  const [focus, setFocus] = useState<string | null>(null);
  const all = days.flat();
  const cities = new Set(all.map((p) => p.city).filter(Boolean));
  const located = all.map((p, i) => ({ ...p, id: String(i) })).filter((p) => p.latitude !== null);
  const number = new Map(located.map((p, i) => [p.id, i + 1]));
  const lines = programme ? days.map((d) => d.filter((p) => p.latitude !== null && p.longitude !== null).map((p) => [p.longitude!, p.latitude!] as [number, number])) : undefined;
  const pick = (i: string) => { setFocus(i); document.getElementById(`p-${i}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const starts = days.map((_, i) => days.slice(0, i).reduce((n, d) => n + d.length, 0));
  return (
    <div className="guide-split">
      {!!located.length && <div className="guide-map"><PlaceMap places={located} pins lines={lines} focus={focus} onSelect={pick} /></div>}
      <div>
        {days.map((places, d) => (
          <section key={d}>
            {days.length > 1 && <h2 className="guide-day">Day {d + 1}</h2>}
            <ol className="guide-list">
              {places.map((p, i) => {
                const id = String(starts[d]! + i), n = number.get(id), { time, note } = programme ? splitTime(p.note) : { time: null, note: p.note };
                const next = programme ? places[i + 1] : undefined, leg = next && legText(p, next);
                return (
                  <li key={id} id={`p-${id}`} className={focus === id ? "on" : undefined}>
                    <button type="button" className="guide-place" onClick={() => setFocus(id)} disabled={!n} aria-label={n ? `Show ${p.name} on the map` : p.name}>
                      <span className="guide-n" aria-hidden>{n ?? "–"}</span>
                      <span className="guide-name">
                        {time && <span className="guide-time">{time}</span>}
                        <strong>{p.name}</strong>
                        {!time && <small>{[categoryLabel[p.category] ?? "Place", cities.size > 1 && p.city].filter(Boolean).join(" · ")}</small>}
                      </span>
                    </button>
                    <a className="button secondary sm" href={directionsUrl(p)} target="_blank" rel="noreferrer" aria-label={`Directions to ${p.name}`}><Navigation size={13} aria-hidden /> Directions</a>
                    {note && <p>{note}</p>}
                    {leg && <p className="guide-leg">{leg}</p>}
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={<div className="page"><LoadingState /></div>}><View /></Suspense>;
}
