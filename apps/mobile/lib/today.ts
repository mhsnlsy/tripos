import type { TripDetail } from "./api";
import { describeDays, type DayKind } from "./plan";

type Stop = TripDetail["days"][number]["places"][number];

/** What a trip's day holds for today, for the Today card on Home. */
export type Today =
  | { kind: "stop"; day: number; base: string | null; stop: Stop; done: number; total: number; last: Stop | null }
  | { kind: "done"; day: number; base: string | null; total: number; last: Stop | null; tomorrow: Stop | null }
  | { kind: "travel"; day: number; from: string | null; to: string | null; tomorrow: Stop | null }
  | { kind: "free"; day: number; base: string | null; tomorrow: Stop | null };

/**
 * Today's day of a dated trip: the next stop not yet marked as visited, or that the day's stops are all done, or that
 * today is a travel or free day. Null when the trip has no dates or today is not one of its days.
 */
export function todayOf(t: TripDetail, today: string, visited: Record<string, string>): Today | null {
  const i = t.days.findIndex((d) => d.date === today);
  if (i < 0) return null;
  const d = t.days[i]!;
  const kinds = describeDays(t.days.map((x) => x.places));
  const k: DayKind | undefined = kinds[i];
  const tomorrow = t.days[i + 1]?.places[0] ?? null;
  const base = k && k.kind !== "travel" ? k.base : null;
  if (!d.places.length) {
    return k?.kind === "travel" ? { kind: "travel", day: d.number, from: k.from, to: k.to, tomorrow }
      : { kind: "free", day: d.number, base, tomorrow };
  }
  const at = (s: Stop) => visited[s.itemId] ?? s.visitedAt ?? "";
  const isDone = (s: Stop) => !!at(s);
  const done = d.places.filter(isDone);
  // The last stop marked today, so the mark can be taken back from the card.
  const last = done.length ? done.reduce((a, b) => (at(a) >= at(b) ? a : b)) : null;
  const next = d.places.find((s) => !isDone(s));
  return next
    ? { kind: "stop", day: d.number, base, stop: next, done: done.length, total: d.places.length, last }
    : { kind: "done", day: d.number, base, total: d.places.length, last, tomorrow };
}
