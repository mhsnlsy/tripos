import "expo-sqlite/localStorage/install";
import { useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { fileImport } from "../modules/file-import/src";
import { api, type Collection, type ImportMatch, type ImportedPlace, type Place, type PlaceDetail } from "./api";
import { categoryFromName, metresBetween, nameLikeness, readExport, SAME_NAME, shortName, type GooglePlace } from "./google-lists";
import { addToMap } from "./shared-maps";
import { useSession } from "./supabase";

/**
 * Brings a Google Maps export into the library. The work is kept on the phone after every place, so it goes on where it
 * stopped after the app was closed. Places are looked up one at a time, because everyone shares one search queue.
 */
export const canImport = !!fileImport;

/** wait: to do. saved/had: in the library, new or from before. check/none: needs the person. skipped: they left it out. */
export type ImportStatus = "wait" | "saved" | "had" | "check" | "none" | "skipped";
export interface ImportItem {
  from: GooglePlace;
  list: number;
  status: ImportStatus;
  /** Unticked by the person before the import started. */
  off?: boolean;
  options?: ImportedPlace[];
  /** What the person chose for it, to be saved as it is. */
  pick?: ImportedPlace;
  placeId?: string;
}
export interface ImportList { title: string; description: string | null; collectionId?: string }
export interface ImportState {
  /** choose: the lists are shown and nothing is saved yet. run: working, or done when nothing waits. */
  phase: "choose" | "run";
  id: string;
  user: string | null;
  lists: ImportList[];
  items: ImportItem[];
  empty: string[];
  notPlaces: number;
  /** A shared map the places also go on, when the person asked for it. */
  mapId?: string | null;
}

const KEY = "tripos.google-import";
const listeners = new Set<() => void>();
let cache: ImportState | null | undefined;
let trouble: string | null = null;

function read(): ImportState | null {
  if (cache !== undefined) return cache;
  try { cache = JSON.parse(localStorage.getItem(KEY) ?? "null") as ImportState | null; } catch { cache = null; }
  if (cache && !Array.isArray(cache.items)) cache = null;
  // A choice left open in the first version, which ticked whole lists.
  const old = cache?.lists as { on?: boolean }[] | undefined;
  if (cache?.phase === "choose" && old?.some((l) => l.on === false)) cache = { ...cache, items: cache.items.map((i) => (old[i.list]?.on === false ? { ...i, off: true } : i)), lists: cache.lists.map(({ title, description }) => ({ title, description })) };
  return cache ?? null;
}
function write(next: ImportState | null) {
  cache = next;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next)); else localStorage.removeItem(KEY);
  } catch { /* storage unavailable: the import lasts until the app closes */ }
  for (const l of listeners) l();
}
function setTrouble(t: string | null) { if (t !== trouble) { trouble = t; for (const l of listeners) l(); } }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export const useImport = () => useSyncExternalStore(subscribe, read, read);
/** Why the import is standing still just now (no connection, search busy), or null. */
export const useImportTrouble = () => useSyncExternalStore(subscribe, () => trouble, () => trouble);

export function importCounts(s: ImportState) {
  const n = { total: 0, wait: 0, saved: 0, had: 0, check: 0, none: 0, skipped: 0 };
  for (const i of s.items) { n.total++; n[i.status]++; }
  return n;
}

/** Reads a chosen or shared file and shows its lists. Returns what went wrong in the person's words, or null. */
export async function loadExport(uri: string): Promise<string | null> {
  if (!fileImport) return "Bu telefonda dosya okunamıyor.";
  const old = read();
  if (old?.phase === "run" && old.items.some((i) => i.status === "wait")) return "Önceki aktarma sürüyor. Bitince yeni dosyayı seçebilirsin.";
  let files: { path: string; text: string }[];
  try { files = await fileImport.read(uri); } catch (e) {
    const code = (e as { code?: string }).code;
    return code === "TOO_LARGE" ? "Bu dosya çok büyük. Google’dan yalnızca “Kaydedilenler”i seçerek indir."
      : code === "BAD_ZIP" ? "ZIP dosyası eksik inmiş görünüyor. Yeniden indirip dene." : "Bu dosya açılamadı. Yeniden seçmeyi dene.";
  }
  const found = readExport(files);
  if (!found.lists.length) return found.empty.length ? "Bu dosyadaki listeler boş." : "Bu dosyada Google Haritalar listesi bulunamadı. Google’dan indirdiğin ZIP dosyasını seç.";
  write({
    phase: "choose", id: String(Date.now()), user: null, empty: found.empty, notPlaces: found.notPlaces,
    lists: found.lists.map((l) => ({ title: l.title, description: l.description })),
    items: found.lists.flatMap((l, list) => l.places.map((from) => ({ from, list, status: "wait" as const }))),
  });
  return null;
}

/** Ticks or unticks places before the import starts. */
export function choosePlaces(items: ImportItem[], on: boolean) {
  const s = read();
  if (s?.phase !== "choose") return;
  const these = new Set(items);
  write({ ...s, items: s.items.map((i) => (these.has(i) && !i.off !== on ? { ...i, off: !on } : i)) });
}
/** Starts bringing in the ticked places. */
export function startImport(user: string, mapId: string | null = null) {
  const s = read();
  if (s?.phase !== "choose") return;
  write({ ...s, phase: "run", user, mapId, items: s.items.filter((i) => !i.off) });
  void run();
}
export function forgetImport() { setTrouble(null); write(null); }

/** The place as Google named it, without a position: kept in the list, left out of the map and the nearby features. */
export const withoutPosition = (p: GooglePlace): ImportedPlace => ({
  provider: "google", providerPlaceId: p.key, name: p.name, category: categoryFromName(p.name), address: p.address, city: null, country: null, latitude: null, longitude: null,
});
/** Answers for places that needed the person: a place to save, or null to leave it out. They go through the same queue. */
export function answer(choices: Map<ImportItem, ImportedPlace | null>) {
  const s = read();
  if (!s) return;
  write({ ...s, items: s.items.map((i) => {
    if (!choices.has(i)) return i;
    const pick = choices.get(i);
    return pick ? { ...i, status: "wait", pick, options: undefined } : { ...i, status: "skipped", options: undefined };
  }) });
  void run();
}

// ---- The work ----

let running = false;
let refresh: () => void = () => undefined;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const post = <T,>(path: string, body: unknown) => api<T>(path, "POST", body);

/** The collection named after the list: the person's own one of that name, or a new one. */
async function collectionFor(list: ImportList): Promise<string> {
  const { items } = await api<{ items: Collection[] }>("/collections");
  const same = items.find((c) => c.title.trim().toLocaleLowerCase("tr") === list.title.trim().toLocaleLowerCase("tr"));
  return same?.id ?? (await post<{ id: string }>("/collections", { title: list.title, description: list.description })).id;
}

/** Google's note goes on the place, unless it already has one of the person's own; then it goes on the list's entry. */
async function keepNote(placeId: string, collectionId: string, note: string) {
  const now = await api<PlaceDetail>(`/places/${placeId}`);
  if (now.note?.trim() === note.trim()) return;
  await api(now.note ? `/collections/${collectionId}/places/${placeId}` : `/places/${placeId}`, "PATCH", { note });
}

/** The library's own copy of a place: the same name close by, or the same name saved without a position. */
const samePlace = (library: Place[], name: string, at: { lat: number; lon: number } | null, within: number) => {
  const names = [name, shortName(name)].filter((n): n is string => !!n);
  const alike = (p: Place) => names.some((n) => nameLikeness(p.name, n) >= SAME_NAME);
  return library.find((p) => (p.latitude === null || p.longitude === null ? p.name === name : !!at && metresBetween(at, { lat: p.latitude, lon: p.longitude }) <= within && alike(p)));
};

async function bringIn(item: ImportItem, collectionId: string, library: Place[], done: ImportItem[], mapId: string | null): Promise<Partial<ImportItem>> {
  const { from } = item;
  let placeId = done.find((d) => d.from.key === from.key && d.placeId)?.placeId;
  let status: ImportStatus = "had";
  const add = (id: string) => post(`/collections/${collectionId}/places`, { placeId: id });
  if (placeId) { await add(placeId); status = "saved"; } else {
    const known = item.pick ? undefined : samePlace(library, from.name, from.at ?? from.hint, 300);
    if (known) { placeId = known.id; await add(placeId); } else {
      let place = item.pick;
      if (!place) {
        const m = await post<ImportMatch>("/places/match", { key: from.key, name: from.name, at: from.at, hint: from.hint, address: from.address });
        if (m.status !== "sure" || !m.place) return { status: m.status === "check" ? "check" : "none", options: m.options };
        place = m.place;
      }
      const at = place.latitude !== null && place.longitude !== null ? { lat: place.latitude, lon: place.longitude } : null;
      const twin = samePlace(library, place.name, at, 150) ?? samePlace(library, from.name, at, 150);
      if (twin) { placeId = twin.id; await add(placeId); } else {
        // The name stays the one in the person's own list; the open map often has it in another language.
        const named = { ...place, name: from.name };
        placeId = (await post<{ placeId: string }>("/places", { place: named, collectionId })).placeId;
        if (!library.some((p) => p.id === placeId)) {
          status = "saved";
          library.push({ id: placeId, name: named.name, category: named.category, address: named.address, city: named.city, country: named.country, latitude: named.latitude, longitude: named.longitude });
        }
      }
    }
  }
  if (from.note) await keepNote(placeId, collectionId, from.note);
  // The note stays in the person's own library; the map gets only the place.
  if (mapId) await addToMap(mapId, [placeId]).catch((e: unknown) => {
    // No longer on that map: the place is still in the library, so the import goes on without it.
    if ((e as { status?: number }).status !== 404) throw e;
  });
  return { status, placeId, pick: undefined, options: undefined };
}

async function run() {
  if (running) return;
  running = true;
  let failures = 0, sinceRefresh = 0;
  let library: Place[] | null = null;
  try {
    for (;;) {
      const s = read();
      if (!s || s.phase !== "run") return;
      const index = s.items.findIndex((i) => i.status === "wait");
      if (index < 0) return;
      const item = s.items[index]!;
      let change: Partial<ImportItem>;
      let collectionId = s.lists[item.list]!.collectionId;
      try {
        library ??= (await api<{ items: Place[] }>("/places")).items;
        collectionId ??= await collectionFor(s.lists[item.list]!);
        change = await bringIn(item, collectionId, library, s.items, s.mapId ?? null);
        failures = 0;
        setTrouble(null);
      } catch (e) {
        const status = (e as { status?: number }).status;
        if (status === 401 || status === 403) { setTrouble(e instanceof Error ? e.message : null); return; }
        if (status === 404 && s.lists[item.list]!.collectionId && failures < 2) {
          // The collection was deleted meanwhile: make it again.
          failures++;
          collectionId = undefined; change = {}; library = null;
        } else if (status === undefined || status === 404 || status === 429 || status >= 500) {
          // No connection, or the search is busy or resting: wait and try the same place again.
          failures++;
          setTrouble(e instanceof Error ? e.message : "Bir şeyler ters gitti.");
          library = null;
          await sleep(Math.min(60_000, 4_000 * 2 ** Math.min(failures, 4)));
          if (read()?.id !== s.id) return;
          // One place that keeps failing while others may work goes to the end for the person to see.
          if (failures < 8 || status === undefined) continue;
          failures = 0;
          change = { status: "none", options: [] };
        } else change = { status: "none", options: [] };
      }
      const now = read();
      if (!now || now.id !== s.id) return;
      write({
        ...now,
        lists: now.lists.map((l, i) => (i === item.list ? { ...l, collectionId } : l)),
        items: now.items.map((i, k) => (k === index ? { ...i, ...change, ...(change.placeId && { from: { ...i.from, url: null, note: null } }) } : i)),
      });
      if (++sinceRefresh >= 15) { sinceRefresh = 0; refresh(); }
    }
  } finally {
    running = false;
    refresh();
  }
}

/** Mounted once: carries on an unfinished import whenever the app is open and the same person is signed in. */
export function useImportRunner() {
  const user = useSession()?.user.id;
  const qc = useQueryClient();
  useEffect(() => {
    refresh = () => { for (const k of ["places", "collections", "collection", "home", "place", "maps", "map"]) void qc.invalidateQueries({ queryKey: [k] }); };
  }, [qc]);
  useEffect(() => {
    if (!user) return;
    const go = () => {
      const s = read();
      if (s?.phase !== "run") return;
      if (s.user !== user) forgetImport(); else { setTrouble(null); void run(); }
    };
    go();
    const sub = AppState.addEventListener("change", (st) => { if (st === "active") go(); });
    return () => sub.remove();
  }, [user]);
}
