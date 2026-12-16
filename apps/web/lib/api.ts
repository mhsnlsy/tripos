"use client";
import { config } from "./config";
import { demoApi, isDemo } from "./demo";
import { supabase } from "./supabase";

export type Confidence = "high" | "medium" | "low";
export interface PlaceMatch {
  provider: "osm"; providerPlaceId: string; name: string; category: string;
  address: string | null; city: string | null; country: string | null; latitude: number; longitude: number;
}
export interface Place {
  id: string; name: string; category: string; address: string | null; city: string | null; country: string | null;
  latitude: number | null; longitude: number | null; note?: string | null;
}
export interface Candidate {
  id: string; name: string; category: string; city: string | null; country: string | null;
  confidenceLevel: Confidence; status: "pending" | "confirmed" | "rejected" | "needs_review";
  evidence: { type: string; description: string }[]; matches: PlaceMatch[]; place: Place | null;
}
export interface Analysis {
  id: string; errorCode: string | null;
  status: "received" | "resolving" | "extracting" | "matching" | "completed" | "partial" | "needs_input" | "failed";
  source: { url: string | null; text: string | null; platform: string; title: string | null; author: string | null; image: string | null };
  candidates: Candidate[];
}
export interface HomeData {
  placeCount: number;
  analyses: { id: string; status: Analysis["status"]; url: string | null; platform: string; title: string | null; image: string | null; placeCount: number; requestedAt: string }[];
}
export interface Collection { id: string; title: string; description: string | null; placeCount: number }
export interface CollectionDetail { id: string; title: string; description: string | null; places: Place[] }
export interface Trip { id: string; title: string; destination: string | null; startsOn: string | null; endsOn: string | null; placeCount: number }
export interface TripDetail {
  id: string; title: string; destination: string | null; startsOn: string | null; endsOn: string | null; notes: string | null;
  days: { id: string; number: number; date: string | null; places: (Place & { itemId: string })[] }[];
}

export async function api<T = void>(path: string, method = "GET", body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  // The demo never reaches the API, so a visitor can't touch real data.
  if (isDemo()) return (await demoApi(path, method, body)) as T;
  const token = (await supabase.auth.getSession()).data.session?.access_token;
  let res: Response;
  try {
    res = await fetch(config.apiUrl + path, {
      method,
      headers: { ...headers, ...(token && { Authorization: `Bearer ${token}` }), ...(body !== undefined && { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Couldn’t reach TripOS. Check your connection and try again.");
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(data?.message ?? "Something went wrong. Please try again.");
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

/** Splits whatever was pasted or shared into a link and the remaining words. */
export function parseShared(...parts: (string | null)[]) {
  const all = parts.filter(Boolean).join("\n");
  const url = /https:\/\/[^\s<>"]+/.exec(all)?.[0] ?? null;
  const text = (url ? all.split(url).join(" ") : all).trim() || null;
  return { sourceUrl: url, sharedText: text };
}

export async function createShare(input: { sourceUrl: string | null; sharedText: string | null }, key: string) {
  const res = await api<{ analysisId: string }>("/shares", "POST", {
    ...(input.sourceUrl && { sourceUrl: input.sourceUrl }),
    ...(input.sharedText && { sharedText: input.sharedText }),
  }, { "Idempotency-Key": key });
  return res.analysisId;
}
