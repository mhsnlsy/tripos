import { config } from "./config";
import { supabase } from "./supabase";

export type Confidence = "high" | "medium" | "low";
export interface PlaceMatch {
  provider: "osm"; providerPlaceId: string; name: string; category: string;
  address: string | null; city: string | null; country: string | null; latitude: number; longitude: number;
}
/** A place to save from a Google Maps export. "google": the open map doesn't have it, so it may have no position. */
export type ImportedPlace = Omit<PlaceMatch, "provider" | "latitude" | "longitude"> & { provider: "osm" | "google"; latitude: number | null; longitude: number | null };
export interface ImportMatch { status: "sure" | "check" | "none"; place: ImportedPlace | null; options: ImportedPlace[] }
export interface Place {
  id: string; name: string; category: string; address: string | null; city: string | null; country: string | null;
  latitude: number | null; longitude: number | null; note?: string | null;
}
export interface PlaceSource {
  id: string; analysisId: string; platform: string; url: string | null; title: string | null; author: string | null;
  image: string | null; sharedAt: string; evidence: string | null;
}
export interface PlaceDetail extends Place {
  note: string | null; website: string | null;
  collections: { id: string; title: string; note: string | null }[];
  trips: { id: string; title: string; days: number[] }[];
  sources: PlaceSource[];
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
  days: { id: string; number: number; date: string | null; places: (Place & { itemId: string; startTime?: string | null; minutes?: number | null; visitedAt?: string | null })[] }[];
}

/** Words a person can act on, whatever the server said. Messages for a bad request or a conflict are written for people already. */
export function friendlyError(status: number, message?: string | null): string {
  if (status === 401) return "Oturumun kapanmış. Devam etmek için yeniden giriş yap.";
  if (status === 403) return "Bu başka bir hesaba ait.";
  if (status === 404) return "Bu artık burada yok. Silinmiş olabilir.";
  if (status === 413) return "Bu gönderilemeyecek kadar büyük. Daha kısa bir video ya da daha az metin dene.";
  if (status === 429) return "Kısa sürede çok fazla istek oldu. Bir dakika bekleyip yeniden dene.";
  if (status >= 500) return "TripOS tarafında bir sorun çıktı. Biraz sonra yeniden dene.";
  // The server writes its messages in English; the app shows them in Turkish.
  const m = (message ?? "").toLowerCase();
  if (status === 409) return m.includes("collection") ? "Bu yer zaten bu koleksiyonda." : m.includes("planned") ? "Bu yer o günde zaten var." : "Bu zaten yapılmış.";
  if (m.includes("two characters")) return "En az iki harf yaz.";
  if (m.includes("sound track")) return "Bu videoda ses yok.";
  if (status === 400 || status === 422) return "Bu istek geçerli değil. Bilgileri kontrol edip yeniden dene.";
  return "Bir şeyler ters gitti. Lütfen yeniden dene.";
}

export async function api<T = void>(path: string, method = "GET", body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const token = (await supabase.auth.getSession()).data.session?.access_token;
  let res: Response;
  // Long enough for a video to be read, short enough that a dead connection doesn't spin for ever.
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 150_000);
  try {
    res = await fetch(config.apiUrl + path, {
      method,
      headers: { Accept: "application/json", ...headers, ...(token && { Authorization: `Bearer ${token}` }), ...(body !== undefined && { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: abort.signal,
    });
  } catch (err) {
    const slow = (err as { name?: string }).name === "TimeoutError" || (err as { name?: string }).name === "AbortError";
    throw new Error(slow ? "TripOS çok geç yanıt veriyor. Biraz sonra yeniden dene." : "TripOS'a ulaşılamadı. İnternet bağlantını kontrol edip yeniden dene.");
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { message?: string } | null;
    throw Object.assign(new Error(friendlyError(res.status, data?.message)), { status: res.status });
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

/** Splits whatever was pasted or shared into a link and the remaining words. */
export function parseShared(...parts: (string | null | undefined)[]) {
  const all = parts.filter(Boolean).join("\n");
  const url = /https:\/\/[^\s<>"]+/.exec(all)?.[0] ?? null;
  const text = (url ? all.split(url).join(" ") : all).trim() || null;
  return { sourceUrl: url, sharedText: text };
}

export async function createShare(input: { sourceUrl: string | null; sharedText: string | null; notes?: string }, key: string) {
  const res = await api<{ analysisId: string }>("/shares", "POST", {
    ...(input.sourceUrl && { sourceUrl: input.sourceUrl }),
    ...(input.sharedText && { sharedText: input.sharedText }),
    ...(input.notes && { readNotes: input.notes.slice(0, 2000) }),
  }, { "Idempotency-Key": key });
  return res.analysisId;
}

/** A stop or place as a share link shows it: public fields only, no ids. */
export interface SharedPlace {
  name: string; category: string; address: string | null; city: string | null; country: string | null;
  latitude: number | null; longitude: number | null; note: string | null;
}
export type Shared =
  | { kind: "trip"; title: string; destination: string | null; startsOn: string | null; endsOn: string | null; days: { number: number; date: string | null; places: SharedPlace[] }[] }
  | { kind: "collection"; title: string; description: string | null; places: SharedPlace[] };

/** Opens a share link. Sent without the visitor's session: a link shows the same thing to everyone. */
export async function getShared(token: string): Promise<Shared | null> {
  let res: Response;
  try {
    res = await fetch(`${config.apiUrl}/shared/${encodeURIComponent(token)}`);
  } catch {
    throw new Error("TripOS'a ulaşılamadı. İnternet bağlantını kontrol edip yeniden dene.");
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("Something went wrong. Please try again.");
  return (await res.json()) as Shared;
}

/** The public address of a share link. The apps and the website open the same /s/ address. */
export const shareUrl = (token: string) => `${config.webUrl}/s/${token}`;

export interface TripIdea { name: string; city: string | null; category: string; why: string; match: PlaceMatch }
export interface TripIdeas { destination: { name: string; country: string | null; kind: "city" | "country" | "region" } | null; cities: { name: string; days: number; why: string }[]; ideas: TripIdea[] }
export interface TravelTips {
  legs: { from: string; to: string; options: { mode: string; duration: string | null; cost: string | null; note: string | null }[] }[];
  cities: { city: string; tips: string[] }[];
}
