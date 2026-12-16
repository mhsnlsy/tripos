import { EmptyState } from "../../components/ui";
export default function Page() {
  return (
    <div className="stack">
      <h1>Collections</h1>
      <EmptyState title="No collections yet" body="Rome, Istanbul cafés, places for someday. Collections arrive in a later release." />
    </div>
  );
}
