import { useCallback, useState } from "react";
import * as Location from "expo-location";
import { distanceLabel, metres, minutesLabel } from "./route";

/** Saved places within this walk of where you are count as near. */
export const NEAR_M = 2000;

export type Here = { latitude: number; longitude: number };
export type NearbyState =
  | { status: "off" }
  | { status: "asking" }
  | { status: "on"; here: Here }
  | { status: "denied"; canAskAgain: boolean }
  | { status: "error" };

/**
 * Where the phone is, read once when "Yakınımda" is tapped and only while the app is open. The permission is asked
 * for at that tap and not before; a refusal is kept as it is, with a way to the settings when Android won't ask again.
 */
export function useNearby() {
  const [state, setState] = useState<NearbyState>({ status: "off" });
  const start = useCallback(async () => {
    setState({ status: "asking" });
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") { setState({ status: "denied", canAskAgain: perm.canAskAgain }); return; }
      const pos = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
        new Promise<null>((r) => setTimeout(() => r(null), 12_000)),
      ]) ?? await Location.getLastKnownPositionAsync();
      if (!pos) { setState({ status: "error" }); return; }
      setState({ status: "on", here: { latitude: pos.coords.latitude, longitude: pos.coords.longitude } });
    } catch { setState({ status: "error" }); }
  }, []);
  const stop = useCallback(() => setState({ status: "off" }), []);
  return { state, start, stop };
}

/** Places with a position, nearest first, with the straight-line distance in metres. */
export function byDistance<P extends { latitude: number | null; longitude: number | null }>(places: P[], here: Here) {
  return places
    .filter((p): p is P & Here => p.latitude !== null && p.longitude !== null)
    .map((p) => ({ p, m: metres(here, p) }))
    .sort((a, b) => a.m - b.m);
}

/** "450 m · 8 dk yürüme": streets add about a third to the straight line, and people walk about 75 m a minute. */
export const walkLabel = (m: number) => `${distanceLabel(m)} · ${minutesLabel(Math.max(1, Math.round((m * 1.3) / 75)))} yürüme`;
