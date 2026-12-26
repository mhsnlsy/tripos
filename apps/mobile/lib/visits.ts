import "expo-sqlite/localStorage/install";
import { useSyncExternalStore } from "react";

/**
 * "Gittim" marks for trip stops, kept on the phone: stop id -> when it was marked. They work without a connection
 * and can be taken back. They stay on this phone only.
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

export function setVisited(itemId: string, visited: boolean) {
  const next = { ...read() };
  if (visited) next[itemId] = next[itemId] ?? new Date().toISOString();
  else delete next[itemId];
  cache = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage unavailable: the mark lasts until the app closes */ }
  for (const l of listeners) l();
}

/** The marks, re-rendering when one changes. */
export function useVisits(): Marks {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, read, read);
}
