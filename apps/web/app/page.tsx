"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Link2 } from "lucide-react";
import { Capture } from "../components/capture";
import { Card, ErrorNote, LoadingState } from "../components/ui";
import { api, type Collection, type HomeData, type Trip } from "../lib/api";
import { dateRange, plural } from "../lib/format";
import { useSession } from "../lib/supabase";

const steps = [
  ["01", "Share", "Send a video, a post or an article that caught your eye."],
  ["02", "Verify", "See each place we found, the words that gave it away, and how sure we are."],
  ["03", "Save", "Keep the ones you love and build your days around them."],
];
const statusLabel: Record<string, string> = {
  received: "Ready to analyze", resolving: "Analyzing…", extracting: "Analyzing…", matching: "Analyzing…",
  needs_input: "Needs a caption", failed: "Couldn’t analyze",
};

function Welcome() {
  return (
    <div className="stack wide">
      <header className="hero">
        <div className="eyebrow">Your entire trip. One intelligent system.</div>
        <h1>Turn travel inspiration <em>into a real trip.</em></h1>
        <p className="lead muted">The café from that reel, the viewpoint from that video, the street your friend mentioned. TripOS finds them, puts them on your map and helps you plan the days.</p>
        <div className="hero-actions"><Link className="button primary" href="/profile">Get started</Link></div>
      </header>
      <div className="grid">
        {steps.map(([n, t, b]) => (
          <Card key={n}><div className="num">{n}</div><h2>{t}</h2><p className="muted">{b}</p></Card>
        ))}
      </div>
    </div>
  );
}

function Dashboard() {
  const home = useQuery({ queryKey: ["home"], queryFn: () => api<HomeData>("/home") });
  const collections = useQuery({ queryKey: ["collections"], queryFn: () => api<{ items: Collection[] }>("/collections") });
  const trips = useQuery({ queryKey: ["trips"], queryFn: () => api<{ items: Trip[] }>("/trips") });
  const today = new Date().toISOString().slice(0, 10);
  const upcoming = trips.data?.items.filter((t) => !t.endsOn || t.endsOn >= today).slice(0, 3) ?? [];
  return (
    <div className="stack wide">
      <header>
        <div className="eyebrow">{home.data?.placeCount ? `${plural(home.data.placeCount, "place")} saved` : "Your travel workspace"}</div>
        <h1>Where did you <em>see it?</em></h1>
      </header>
      <Capture />
      <ErrorNote error={home.error} />
      {home.isPending && <LoadingState />}
      {home.data?.analyses.length === 0 && (
        <div className="grid">
          {steps.map(([n, t, b]) => (
            <Card key={n}><div className="num">{n}</div><h2>{t}</h2><p className="muted">{b}</p></Card>
          ))}
        </div>
      )}
      {!!home.data?.analyses.length && (
        <section>
          <div className="section-head"><h2>Recent discoveries</h2></div>
          <ul className="rows">
            {home.data.analyses.map((a) => (
              <li key={a.id}>
                <Link href={`/analysis?id=${a.id}`} className="rowlink">
                  {a.image
                    ? <img className="thumb" src={a.image} alt="" referrerPolicy="no-referrer" /> // eslint-disable-line
                    : <span className="thumb"><Link2 size={20} strokeWidth={1.6} aria-hidden /></span>}
                  <span className="rowtext"><strong>{a.title || a.url || "Shared text"}</strong><small>{statusLabel[a.status] ?? plural(a.placeCount, "place")}</small></span>
                  <ChevronRight size={18} aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!!upcoming.length && (
        <section>
          <div className="section-head"><h2>Upcoming trips</h2><Link href="/trips">All trips</Link></div>
          <div className="tiles">
            {upcoming.map((t) => (
              <Link key={t.id} className="tile" href={`/trip?id=${t.id}`}><strong>{t.title}</strong><small>{dateRange(t.startsOn, t.endsOn)}</small></Link>
            ))}
          </div>
        </section>
      )}
      {!!collections.data?.items.length && (
        <section>
          <div className="section-head"><h2>Collections</h2><Link href="/collections">All collections</Link></div>
          <div className="tiles">
            {collections.data.items.slice(0, 3).map((c) => (
              <Link key={c.id} className="tile" href={`/collection?id=${c.id}`}><strong>{c.title}</strong><small>{plural(c.placeCount, "place")}</small></Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export default function Home() {
  const session = useSession();
  if (session === undefined) return <LoadingState />;
  return session ? <Dashboard /> : <Welcome />;
}
