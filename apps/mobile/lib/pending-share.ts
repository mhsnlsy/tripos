import "expo-sqlite/localStorage/install";
/** Something shared into TripOS while signed out waits here until the person signs in. */
const KEY = "tripos.pending-share";

export interface PendingShare { text: string; at: number }

export function savePendingShare(text: string) {
  try { localStorage.setItem(KEY, JSON.stringify({ text, at: Date.now() } satisfies PendingShare)); } catch { /* storage unavailable */ }
}
export function takePendingShare(): string | null {
  try {
    const raw = localStorage.getItem(KEY);
    localStorage.removeItem(KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as PendingShare;
    // A share older than a day is stale: the person has moved on.
    return Date.now() - p.at < 86_400_000 ? p.text : null;
  } catch { return null; }
}
export function hasPendingShare() {
  try { return !!localStorage.getItem(KEY); } catch { return false; }
}
