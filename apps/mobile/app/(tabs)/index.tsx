import { Body, Card, Heading, Screen } from "../../components/ui";
const steps = [
  ["01  Share", "Send a reel, a video or an article that caught your eye."],
  ["02  Verify", "See each place we found, the evidence for it, and how sure we are."],
  ["03  Save", "Keep the ones you love and build a trip around them."],
] as const;
export default function Home() {
  return (
    <Screen eyebrow="TripOS" title={"Turn travel inspiration\ninto a real trip."}>
      <Body muted>Sharing to TripOS arrives in a later release. This is how it will work.</Body>
      {steps.map(([t, b]) => <Card key={t}><Heading>{t}</Heading><Body muted>{b}</Body></Card>)}
    </Screen>
  );
}
