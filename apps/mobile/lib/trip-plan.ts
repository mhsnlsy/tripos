import { api, type TripDetail } from "./api";
import { daysBetween } from "./format";
import { planDays } from "./plan";

export const MAX_DAYS = 30;
/** The trip's length in days from its dates, or null when it has none. */
export const dateDays = (t: { startsOn: string | null; endsOn: string | null }) =>
  (t.startsOn && t.endsOn && t.endsOn >= t.startsOn ? daysBetween(t.startsOn, t.endsOn) + 1 : null);

/** Spreads every stop of the trip over `n` days (adding days when needed) and puts each day in a short walking order. */
export async function arrangeDays(tripId: string, n: number) {
  let trip = await api<TripDetail>(`/trips/${tripId}`);
  if (trip.days.length < n) {
    for (let k = trip.days.length; k < n; k++) await api(`/trips/${tripId}/days`, "POST");
    trip = await api<TripDetail>(`/trips/${tripId}`);
  }
  const items = trip.days.flatMap((d) => d.places.map((p) => ({ ...p, dayId: d.id })));
  const seen = new Set<string>();
  const unique = items.filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
  const plan = planDays(unique, n);
  const rank = new Map<string, number>();
  for (const [i, list] of plan.entries()) {
    const dayId = trip.days[i]!.id;
    for (const [j, p] of list.entries()) {
      rank.set(p.itemId, j);
      if (p.dayId === dayId) continue;
      try {
        await api(`/trip-items/${p.itemId}/plan`, "PATCH", { startTime: p.startTime ? p.startTime.slice(0, 5) : null, minutes: p.minutes ?? null, dayId });
      } catch (err) {
        // The same place is already on that day: leave this copy where it is. Anything else stops the plan and shows why.
        if ((err as { status?: number }).status !== 409) throw err;
      }
    }
  }
  trip = await api<TripDetail>(`/trips/${tripId}`);
  for (const d of trip.days) {
    const ids = d.places.map((p) => p.itemId);
    const sorted = [...ids].sort((a, b) => (rank.get(a) ?? 1e6) - (rank.get(b) ?? 1e6));
    if (sorted.length > 1 && sorted.some((x, i) => x !== ids[i])) await api(`/trip-days/${d.id}/order`, "PUT", { itemIds: sorted });
  }
}

