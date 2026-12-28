import "expo-sqlite/localStorage/install";
import { useSyncExternalStore } from "react";
import { cleanName as clean } from "./sender";

/**
 * Who recommended a place, kept on this phone only: a friend's name is theirs, so it isn't sent anywhere and never shows
 * on a shared page. `shares` holds the name given to a shared message, until its places are saved.
 */
const KEY = "tripos.people";
interface People { places: Record<string, string>; shares: Record<string, string> }
const listeners = new Set<() => void>();
let cache: People | null = null;

function read(): People {
  if (cache) return cache;
  let v: Partial<People> | null = null;
  try { v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<People>; } catch { /* unreadable: start empty */ }
  cache = { places: v?.places ?? {}, shares: v?.shares ?? {} };
  return cache;
}
function write(next: People) {
  cache = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage unavailable: kept until the app closes */ }
  for (const l of listeners) l();
}

/** The name for a place; an empty one says nobody, and a shared message then doesn't fill it in again. */
export function setRecommender(placeId: string, name: string) {
  const p = read();
  write({ ...p, places: { ...p.places, [placeId]: clean(name) } });
}
/** The name for a shared message and for the places already saved from it. */
export function setShareRecommender(shareId: string, name: string, placeIds: string[]) {
  const p = read(), n = clean(name);
  write({ places: { ...p.places, ...Object.fromEntries(placeIds.map((id) => [id, n])) }, shares: { ...p.shares, [shareId]: n } });
}
/** Gives places just saved from a message its name, leaving any name set on the place itself. */
export function carryRecommender(shareId: string, placeIds: string[]) {
  const p = read(), n = p.shares[shareId];
  const missing = n ? placeIds.filter((id) => !(id in p.places)) : [];
  if (missing.length) write({ ...p, places: { ...p.places, ...Object.fromEntries(missing.map((id) => [id, n!])) } });
}
export function clearPeople() { write({ places: {}, shares: {} }); }

export function usePeople(): People {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, read, read);
}
/** Names used before, most used first, to pick instead of typing. */
export function knownNames(p: People): string[] {
  const n = new Map<string, number>();
  for (const x of [...Object.values(p.places), ...Object.values(p.shares)]) if (x) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([x]) => x).slice(0, 6);
}

/** What the person sends to the friend; they can change it before it goes. */
export const thanksText = (place: string) => `Önerdiğin yere gittim: ${place}. Teşekkürler!`;
