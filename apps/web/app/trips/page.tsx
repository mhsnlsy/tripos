import { EmptyState } from "../../components/ui";
export default function Page() {
  return (
    <div className="stack">
      <h1>Trips</h1>
      <EmptyState title="No trips yet" body="Destinations, dates and day-by-day plans arrive in a later release." />
    </div>
  );
}
