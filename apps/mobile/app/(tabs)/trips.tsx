import { EmptyState, Screen } from "../../components/ui";
export default function Page() {
  return (
    <Screen title="Trips">
      <EmptyState title="No trips yet" body="Destinations, dates and day-by-day plans arrive in a later release." />
    </Screen>
  );
}
