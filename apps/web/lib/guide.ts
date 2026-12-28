// Reading a guest map: programmes linked from a collection's description, times written in stop notes, walks between stops.
import type { SharedPlace } from "./api";

const LINK = /https?:\/\/[^\s/]+\/s\/([A-Za-z0-9_-]{24,64})(?=$|[\s.,;)])/g;

/** Takes the share links of trips out of a description: they are shown as programmes, not as text. */
export function splitProgrammes(description: string | null) {
  const tokens = [...new Set([...(description ?? "").matchAll(LINK)].map((m) => m[1]!))].slice(0, 4);
  const text = (description ?? "").replace(LINK, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return { text, tokens };
}

/** "9:30 AM · Start early" is a time and a note; so is "Late afternoon · …". */
export function splitTime(note: string | null): { time: string | null; note: string | null } {
  const m = /^\s*([^·\n]{1,20}?)\s*·\s*([\s\S]*)$/.exec(note ?? "");
  return m ? { time: m[1]!, note: m[2]!.trim() || null } : { time: null, note };
}

const rad = (deg: number) => (deg * Math.PI) / 180;
/** A rough walk to the next stop (streets taken as 1.3 times the straight line, 4.5 km/h), or null when it's too far to walk. */
export function legText(a: SharedPlace, b: SharedPlace): string | null {
  if (a.latitude === null || a.longitude === null || b.latitude === null || b.longitude === null) return null;
  const h = Math.sin(rad(b.latitude - a.latitude) / 2) ** 2
    + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  const minutes = (2 * 6371 * Math.asin(Math.sqrt(h)) * 1.3 * 60) / 4.5;
  return minutes > 32 ? null : `About ${Math.max(5, Math.round(minutes / 5) * 5)} min walk to the next stop`;
}
