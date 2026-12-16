import { EmptyState, Screen } from "../../components/ui";
export default function Page() {
  return (
    <Screen title="Map">
      <EmptyState title="Your places, on a map" body="Saved places will appear here once the map is connected." />
    </Screen>
  );
}
