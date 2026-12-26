import "expo-sqlite/localStorage/install";
/** Something shared into TripOS waits here until it has been read and sent, across a sign-in if needed. */
const KEY = "tripos.pending-share";

/** A video or picture shared to TripOS, copied into the app's own cache. */
export interface SharedFile { path: string; mime: string }
export interface PendingShare { text: string; file?: SharedFile | null; files?: SharedFile[] | null; at: number }

/** files: several pictures shared at once (a batch of screenshots); file: one video or picture. */
export function savePendingShare(text: string, file?: SharedFile | null, files?: SharedFile[] | null) {
  try { localStorage.setItem(KEY, JSON.stringify({ text, file: file ?? null, files: files?.length ? files : null, at: Date.now() } satisfies PendingShare)); } catch { /* storage unavailable */ }
}
export function takePendingShare(): { text: string; file: SharedFile | null; files: SharedFile[] } | null {
  try {
    const raw = localStorage.getItem(KEY);
    localStorage.removeItem(KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as PendingShare;
    // A share older than a day is stale: the person has moved on.
    if (Date.now() - p.at >= 86_400_000) return null;
    const files = Array.isArray(p.files) ? p.files : [];
    if (!p.text?.trim() && !p.file && !files.length) return null;
    return { text: p.text ?? "", file: p.file ?? null, files };
  } catch { return null; }
}
export function hasPendingShare() {
  try { return !!localStorage.getItem(KEY); } catch { return false; }
}
