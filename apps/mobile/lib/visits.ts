import "expo-sqlite/localStorage/install";
import { useSyncExternalStore } from "react";

/**
 * "Gittim" marks, kept on this phone only: trip stop id or place id -> when it was marked. A mark on a trip stop marks
 * its place too, so reminders and suggestions leave it out; a mark on the place alone doesn't tick stops of later trips.
 * They work without a connection and can be taken back (an empty string: taken back on purpose).
 */
const KEY = "tripos.visits";
type Marks = Record<string, string>;
const listeners = new Set<() => void>();
let cache: Marks | null = null;

function read(): Marks {
  if (cache) return cache;
  try { cache = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Marks; } catch { cache = {}; }
  if (!cache || typeof cache !== "object") cache = {};
  return cache;
}
function write(next: Marks) {
  cache = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage unavailable: the mark lasts until the app closes */ }
  for (const l of listeners) l();
}

/** Marks a place, or a trip stop together with its place. */
export function setVisited(id: string, visited: boolean, placeId?: string) {
  const next = { ...read() };
  const now = new Date().toISOString();
  if (visited) next[id] = next[id] || now;
  else if (placeId) delete next[id];
  else next[id] = "";
  if (placeId) next[placeId] = visited ? next[placeId] || now : "";
  write(next);
}

/** Stops marked before places had marks of their own: gives their places the same mark, once. */
export function adoptVisits(stops: { itemId: string; id: string }[]) {
  const marks = read();
  const missing = stops.filter((s) => marks[s.itemId] && !(s.id in marks));
  if (missing.length) write({ ...marks, ...Object.fromEntries(missing.map((s) => [s.id, marks[s.itemId]!])) });
}

/** The marks, re-rendering when one changes. */
export function useVisits(): Marks {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, read, read);
}
