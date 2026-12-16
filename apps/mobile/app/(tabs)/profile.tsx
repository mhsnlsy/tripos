import { EmptyState, Screen } from "../../components/ui";
export default function Page() {
  return (
    <Screen title="Profile">
      <EmptyState title="Not signed in" body="Accounts and settings are not connected yet." />
    </Screen>
  );
}
