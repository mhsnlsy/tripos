import { EmptyState } from "../../components/ui";
export default function Page() {
  return (
    <div className="stack">
      <h1>Map</h1>
      <EmptyState title="Your places, on a map" body="Saved places will appear here once the map is connected." />
    </div>
  );
}
