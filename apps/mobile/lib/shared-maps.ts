import "expo-sqlite/localStorage/install";
import { useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, type Place } from "./api";
import { config } from "./config";

/** A map two people put places on. Only what is added to it is visible to the other person. */
export interface SharedMapSummary { id: string; title: string; placeCount: number; members: { name: string; me: boolean }[] }
export interface MapMember { id: string; name: string; me: boolean; owner: boolean }
export interface MapPin extends Place {
  /** The video or post it came from. */
  sourceUrl: string | null;
  addedAt: string;
  /** Member ids; null when that person is no longer on the map. */
  addedBy: string | null;
  visitedAt: string | null;
  visitedBy: string | null;
}
export interface SharedMap { id: string; title: string; owner: boolean; members: MapMember[]; invite: string | null; places: MapPin[] }
export interface MapInvite { title: string; from: string }

/** The other person's additions show up without pulling the screen: the open map asks again this often. */
const REFRESH_MS = 20_000;

export const useSharedMaps = (enabled = true) =>
  useQuery({ queryKey: ["maps"], enabled, queryFn: () => api<{ items: SharedMapSummary[] }>("/maps") });
export const useSharedMap = (id: string) =>
  useQuery({ queryKey: ["map", id], queryFn: () => api<SharedMap>(`/maps/${id}`), refetchInterval: REFRESH_MS });

export const inviteUrl = (token: string) => `${config.webUrl}/m/${token}`;
export const isInviteToken = (t: string) => /^[A-Za-z0-9_-]{24,64}$/.test(t);

/** Who an invite is from. Asked without the visitor's session, like a share link; null when it no longer works. */
export async function getInvite(token: string): Promise<MapInvite | null> {
  let res: Response;
  try { res = await fetch(`${config.apiUrl}/map-invites/${encodeURIComponent(token)}`); } catch {
    throw new Error("TripOS'a ulaşılamadı. İnternet bağlantını kontrol edip yeniden dene.");
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("Bir şeyler ters gitti. Lütfen yeniden dene.");
  return (await res.json()) as MapInvite;
}

/** Puts places from the person's own library on a map, in batches the server takes. Ones already there are left as they are. */
export async function addToMap(mapId: string, placeIds: string[]): Promise<number> {
  let added = 0;
  const ids = [...new Set(placeIds)];
  for (let i = 0; i < ids.length; i += 200) added += (await api<{ added: number }>(`/maps/${mapId}/places`, "POST", { placeIds: ids.slice(i, i + 200) })).added;
  return added;
}

// ---- Kept on the phone: which map is open, and an invite waiting for sign-in ----
const MAP_KEY = "tripos.map", INVITE_KEY = "tripos.map-invite";
const listeners = new Set<() => void>();
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string | null) => {
  try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* storage unavailable */ }
  for (const l of listeners) l();
};
export const openMap = (id: string) => set(MAP_KEY, id);
/** The map last opened, or the most recently changed one. */
export function useCurrentMap(items: SharedMapSummary[] | undefined): SharedMapSummary | undefined {
  const id = useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => get(MAP_KEY), () => null);
  return items?.find((m) => m.id === id) ?? items?.[0];
}
export const savePendingInvite = (token: string) => set(INVITE_KEY, token);
export const pendingInvite = () => { const t = get(INVITE_KEY); return t && isInviteToken(t) ? t : null; };
export const clearPendingInvite = () => set(INVITE_KEY, null);
export const forgetMaps = () => { set(MAP_KEY, null); set(INVITE_KEY, null); };

/** Mine is the app's orange, the other person's violet; a place whose adder has left is grey. */
export const pinColor = { me: "#F0531C", other: "#7A3FF2", gone: "#8A8A91" };
export const colorOf = (m: MapMember | undefined) => (!m ? pinColor.gone : m.me ? pinColor.me : pinColor.other);
