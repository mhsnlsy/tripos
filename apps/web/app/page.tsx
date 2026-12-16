import { PasteLink } from "../components/paste-link";
import { Card } from "../components/ui";
const steps = [
  ["01", "Share", "Send a reel, a video or an article that caught your eye."],
  ["02", "Verify", "See each place we found, the evidence for it, and how sure we are."],
  ["03", "Save", "Keep the ones you love and build a trip around them."],
];
export default function Home() {
  return (
    <div className="stack">
      <header>
        <div className="eyebrow">Your entire trip. One intelligent system.</div>
        <h1>Turn travel inspiration<br />into a real trip.</h1>
        <p className="muted">On your phone, use Share and choose TripOS. Here on the web, paste a link.</p>
      </header>
      <PasteLink />
      <div className="grid">
        {steps.map(([n, t, b]) => (
          <Card key={n}><div className="num">{n}</div><h2>{t}</h2><p className="muted">{b}</p></Card>
        ))}
      </div>
    </div>
  );
}
