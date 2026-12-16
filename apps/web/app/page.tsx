"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Bookmark, Check, ChevronRight, Link2, ListChecks, Plus, Route, Share2 } from "lucide-react";
import { Composer } from "../components/capture";
import { DemoButton } from "../components/demo";
import { PlaceMap } from "../components/place-map";
import { CategoryIcon, ErrorNote, LoadingState } from "../components/ui";
import { api, type Analysis, type Collection, type HomeData, type Trip } from "../lib/api";
import { dateParts, dateRange, plural, timeAgo, tripTiming } from "../lib/format";
import { useDemo } from "../lib/demo";
import { useSession } from "../lib/supabase";

const SAMPLE = [
  { id: "1", name: "Namlı Gurme", category: "restaurant", address: "Karaköy, Istanbul", latitude: 41.0227, longitude: 28.9771, level: "high" },
  { id: "2", name: "Galata Tower", category: "viewpoint", address: "Beyoğlu, Istanbul", latitude: 41.0256, longitude: 28.9742, level: "high" },
  { id: "3", name: "Karaköy Güllüoğlu", category: "cafe", address: "Karaköy, Istanbul", latitude: 41.0222, longitude: 28.9772, level: "medium" },
  { id: "4", name: "Salt Galata", category: "museum", address: "Bankalar Cd., Istanbul", latitude: 41.0237, longitude: 28.9737, level: "high" },
];

function Welcome() {
  return (
    <div className="page">
      <section className="landing">
        <div>
          <div className="badge-line"><b>Beta</b> Web now, Android and iOS next</div>
          <h1>Saw a place online? <span>Put it on your map.</span></h1>
          <p className="lead">Share a reel, a video or a friend’s list. TripOS picks out the places, shows you why it thinks so, checks each one on the map and keeps the ones you confirm.</p>
          <div className="cta">
            <Link className="button primary lg" href="/profile?mode=signup">Create an account <ArrowRight size={16} /></Link>
            <DemoButton size="lg" />
            <Link className="button ghost lg" href="/profile">Sign in</Link>
          </div>
        </div>
        <div className="preview" aria-label="Example: a TikTok about Karaköy turned into four places">
          <PlaceMap places={SAMPLE} />
          <div className="preview-card">
            <header><Link2 size={13} /> <b>A TikTok about Karaköy</b> · {SAMPLE.length} places</header>
            <ul>
              {SAMPLE.map((p) => (
                <li key={p.id} className="row">
                  <CategoryIcon category={p.category} />
                  <span className="rowtext"><strong>{p.name}</strong><small>{p.address}</small></span>
                  <span className={`pill ${p.level}`}>{p.level === "high" ? "Sure" : "Likely"}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
      <section className="flow">
        <div><Share2 size={18} /><h3>Share from any app</h3><p>Use the Share button in TikTok, Instagram, YouTube or your browser, or paste a link here.</p></div>
        <div><ListChecks size={18} /><h3>Check what it found</h3><p>Every place comes with the words that point to it and how sure TripOS is. You confirm or correct.</p></div>
        <div><Route size={18} /><h3>Plan the days</h3><p>Group places into collections, then drop them into trip days and get directions in order.</p></div>
      </section>
    </div>
  );
}

const statusPill: Record<Analysis["status"], [string, string]> = {
  received: ["Queued", "working"], resolving: ["Reading", "working accent"], extracting: ["Finding places", "working accent"], matching: ["Checking map", "working accent"],
  completed: ["Done", "positive"], partial: ["Done", "positive"], needs_input: ["Needs a caption", "caution"], failed: ["Failed", "negative"],
};
const hello = () => { const h = new Date().getHours(); return h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };

function TripRow({ t }: { t: Trip }) {
  const p = t.startsOn ? dateParts(t.startsOn) : null;
  const timing = tripTiming(t.startsOn, t.endsOn);
  return (
    <Link className="mini" href={`/trip?id=${t.id}`}>
      <span className={p ? "datebox" : "datebox none"}><span>{p?.month ?? "TBD"}</span><span>{p?.day ?? "–"}</span></span>
      <span className="rowtext"><strong>{t.title}</strong><small>{timing.state === "undated" ? plural(t.placeCount, "place") : `${timing.label} · ${dateRange(t.startsOn, t.endsOn)}`}</small></span>
    </Link>
  );
}

function Dashboard() {
  const home = useQuery({ queryKey: ["home"], queryFn: () => api<HomeData>("/home") });
  const collections = useQuery({ queryKey: ["collections"], queryFn: () => api<{ items: Collection[] }>("/collections") });
  const trips = useQuery({ queryKey: ["trips"], queryFn: () => api<{ items: Trip[] }>("/trips") });
  const upcoming = trips.data?.items.filter((t) => tripTiming(t.startsOn, t.endsOn).state !== "past").slice(0, 3) ?? [];
  const analyses = home.data?.analyses ?? [];
  const demo = useDemo();
  return (
    <div className="page">
      <header className="head">
        <div>
          <h1>{hello()}</h1>
          <div className="stats meta">
            <span><b>{home.data?.placeCount ?? "–"}</b> places</span>
            <span><b>{collections.data?.items.length ?? "–"}</b> collections</span>
            <span><b>{trips.data?.items.length ?? "–"}</b> trips</span>
          </div>
        </div>
      </header>
      <div className="home-grid">
        <div className="section" style={{ gap: 28 }}>
          <Composer examples={demo || home.data?.analyses.length === 0} catchPaste />
          <section className="section">
            <div className="section-head"><h2>Recent finds</h2>{!!analyses.length && <span className="meta">{analyses.length} latest</span>}</div>
            <ErrorNote error={home.error} />
            {home.isPending && <LoadingState />}
            {home.data && !analyses.length && (
              <div className="empty" style={{ padding: "32px 20px" }}>
                <span className="empty-icon"><Check size={18} /></span>
                <h2>Nothing here yet</h2>
                <p>Paste a link above, pick an example, or share a post to TripOS from your phone. Whatever you send shows up here.</p>
              </div>
            )}
            {!!analyses.length && (
              <ul className="list">
                {analyses.map((a) => {
                  const [label, tone] = statusPill[a.status] ?? ["", ""];
                  const done = a.status === "completed" || a.status === "partial";
                  return (
                    <li key={a.id}>
                      <Link href={`/analysis?id=${a.id}`} className="row">
                        {a.image
                          ? <img className="thumb" src={a.image} alt="" referrerPolicy="no-referrer" />
                          : <span className="thumb"><Link2 size={17} strokeWidth={1.7} aria-hidden /></span>}
                        <span className="rowtext">
                          <strong>{a.title || a.url?.replace(/^https?:\/\/(www\.)?/, "") || "Shared text"}</strong>
                          <small className="mono">{a.platform !== "other" ? `${a.platform} · ` : ""}{timeAgo(a.requestedAt)}</small>
                        </span>
                        <span className="row-end">
                          {done ? <span className="pill plain">{plural(a.placeCount, "place")}</span> : <span className={`pill ${tone}`}>{label}</span>}
                          <ChevronRight size={16} className="faint" aria-hidden />
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
        <aside className="side-col">
          <section className="section">
            <div className="section-head"><h2>Trips</h2><Link href="/trips">{upcoming.length ? "All" : "Plan one"}</Link></div>
            {trips.isPending ? <LoadingState rows={2} /> : upcoming.length ? (
              <ul className="list">{upcoming.map((t) => <li key={t.id}><TripRow t={t} /></li>)}</ul>
            ) : (
              <Link href="/trips?new=1" className="tile new" style={{ minHeight: 84 }}><Plus size={18} /> New trip</Link>
            )}
          </section>
          <section className="section">
            <div className="section-head"><h2>Collections</h2><Link href="/collections">{collections.data?.items.length ? "All" : "Start one"}</Link></div>
            {collections.isPending ? <LoadingState rows={2} /> : collections.data?.items.length ? (
              <ul className="list">
                {collections.data.items.slice(0, 5).map((c) => (
                  <li key={c.id}>
                    <Link className="mini" href={`/collection?id=${c.id}`}>
                      <span className="cat"><Bookmark size={15} strokeWidth={1.8} /></span>
                      <span className="rowtext"><strong>{c.title}</strong></span>
                      <span className="meta">{c.placeCount}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <Link href="/collections?new=1" className="tile new" style={{ minHeight: 84 }}><Plus size={18} /> New collection</Link>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

export default function Home() {
  const session = useSession();
  if (session === undefined) return <div className="page"><LoadingState /></div>;
  return session ? <Dashboard /> : <Welcome />;
}
