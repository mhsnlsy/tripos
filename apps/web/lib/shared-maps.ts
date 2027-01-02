"use client";
import { api, type Analysis, type PlaceMatch } from "./api";
import { config } from "./config";

// The web side of a map two people share, for someone without the Android app. In Turkish, like the app that sent the invite.
export interface Pin {
  id: string; name: string; category: string; address: string | null; city: string | null; country: string | null; latitude: number | null; longitude: number | null;
  sourceUrl: string | null; addedAt: string; addedBy: string | null; visitedAt: string | null; visitedBy: string | null;
}
export interface SharedMap { id: string; title: string; owner: boolean; members: { id: string; name: string; me: boolean; owner: boolean }[]; invite: string | null; places: Pin[] }
export interface MapSummary { id: string; title: string; placeCount: number; members: { name: string; me: boolean }[] }

const KEY = "tripos.map-invite";
export const isInviteToken = (t: string | null): t is string => !!t && /^[A-Za-z0-9_-]{24,64}$/.test(t);
export const keepInvite = (token: string) => { try { localStorage.setItem(KEY, token); } catch { /* storage unavailable */ } };
export const keptInvite = () => { try { const t = localStorage.getItem(KEY); return isInviteToken(t) ? t : null; } catch { return null; } };
export const dropInvite = () => { try { localStorage.removeItem(KEY); } catch { /* storage unavailable */ } };

const NEXT = "tripos.after-sign-in";
/** Google may only send people back to /profile, so where they were going waits on the device. */
export const returnHere = () => { try { localStorage.setItem(NEXT, "ortak"); } catch { /* storage unavailable */ } };
/** Where to go after signing in from the shared map page, asked once: an open invite first. Null for any other sign-in. */
export function takeReturn(): string | null {
  const invite = keptInvite();
  let next: string | null = null;
  try { next = localStorage.getItem(NEXT); localStorage.removeItem(NEXT); } catch { /* storage unavailable */ }
  return invite ? `/ortak?t=${invite}` : next ? "/ortak" : null;
}

/** Asked without the visitor's session; null when the invite was used, cancelled or has expired. */
export async function getInvite(token: string): Promise<{ title: string; from: string } | null> {
  const res = await fetch(`${config.apiUrl}/map-invites/${encodeURIComponent(token)}`, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("invite");
  return (await res.json()) as { title: string; from: string };
}
export const listMaps = () => api<{ items: MapSummary[] }>("/maps");
export const getMap = (id: string) => api<SharedMap>(`/maps/${id}`);

/** Saves a found place to the person's own library and copies it onto the map. */
export async function addFound(mapId: string, candidateId: string, place: PlaceMatch) {
  const { placeId } = await api<{ placeId: string }>(`/candidates/${candidateId}`, "POST", { decision: "save", place, collectionId: null });
  await api(`/maps/${mapId}/places`, "POST", { placeIds: [placeId] });
}
export const runAnalysis = (id: string) => api<Analysis>(`/analyses/${id}/run`, "POST", { extraText: null });
