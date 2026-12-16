import { EmptyState } from "../../components/ui";
export default function Page() {
  return (
    <div className="stack">
      <h1>Profile</h1>
      <EmptyState title="Not signed in" body="Accounts and settings are not connected yet." />
    </div>
  );
}
