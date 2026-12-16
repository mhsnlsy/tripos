import { EmptyState, Screen } from "../../components/ui";
export default function Page() {
  return (
    <Screen title="Collections">
      <EmptyState title="No collections yet" body="Rome, Istanbul cafés, places for someday. Collections arrive in a later release." />
    </Screen>
  );
}
