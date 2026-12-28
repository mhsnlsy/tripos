import "expo-sqlite/localStorage/install";
import { useEffect, useSyncExternalStore } from "react";
import { AppState, PermissionsAndroid, Platform } from "react-native";
import * as Location from "expo-location";
import { useQuery } from "@tanstack/react-query";
import { reminders, type ReminderSync } from "../modules/reminders/src";
import { api, type Place } from "./api";
import { config } from "./config";
import { categoryLabel } from "./format";
import { usePeople } from "./people";
import { useSession } from "./supabase";
import { useVisits } from "./visits";

export const canRemind = !!reminders;

/** Both kinds are off until the person turns them on. `asked`: Home offered them once and got an answer. */
export interface ReminderSettings { near: boolean; weekend: boolean; asked: boolean; hidden: string | null }
const KEY = "tripos.reminders";
const OFF: ReminderSettings = { near: false, weekend: false, asked: false, hidden: null };
const listeners = new Set<() => void>();
let cache: ReminderSettings | null = null;
function read(): ReminderSettings {
  if (cache) return cache;
  try { cache = { ...OFF, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<ReminderSettings>) }; } catch { cache = OFF; }
  return cache;
}
export function setReminders(change: Partial<ReminderSettings>) {
  cache = { ...read(), ...change };
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* storage unavailable: lasts until the app closes */ }
  for (const l of listeners) l();
}
export function useReminderSettings() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, read, read);
}

const INDOOR = new Set(["museum", "cafe", "restaurant", "bar", "shop"]);

export type Refusal = "notifications" | "location" | "always";
/** Asks for what a reminder needs, one after another, and says which one was refused. */
export async function askFor(kind: "near" | "weekend"): Promise<Refusal | null> {
  if (Platform.OS === "android" && Number(Platform.Version) >= 33) await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS!);
  if (!reminders?.status().canNotify) return "notifications";
  if ((await Location.requestForegroundPermissionsAsync()).status !== "granted") return "location";
  if (kind === "near") {
    if ((await Location.requestBackgroundPermissionsAsync()).status !== "granted" || !reminders.status().canWatch) return "always";
  }
  return null;
}

/** Roughly where the phone is, only if the person already allowed it. Never asks. */
async function lastArea(): Promise<ReminderSync["here"]> {
  try {
    if ((await Location.getForegroundPermissionsAsync()).status !== "granted") return undefined;
    const pos = await Location.getLastKnownPositionAsync()
      ?? await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }), new Promise<null>((r) => setTimeout(() => r(null), 8_000))]);
    return pos ? { lat: pos.coords.latitude, lon: pos.coords.longitude } : undefined;
  } catch { return undefined; }
}

let last = "";
/** Hands the switches and the places not yet visited to the phone's side, which works while TripOS is closed. */
export async function syncReminders(places: Place[], visits: Record<string, string>, from: Record<string, string>, force = false) {
  if (!reminders) return;
  const s = read();
  const body: ReminderSync = {
    near: s.near, weekend: s.weekend, apiUrl: config.apiUrl, ...config.reminderTest,
    places: places.filter((p) => p.latitude !== null && p.longitude !== null && !visits[p.id]).map((p) => ({
      id: p.id, name: p.name, label: categoryLabel[p.category] ?? "Yer", city: p.city, from: from[p.id] || null,
      lat: p.latitude!, lon: p.longitude!, indoor: INDOOR.has(p.category), stay: p.category === "hotel",
    })),
  };
  const key = JSON.stringify(body);
  if (key === last && !force) return;
  await reminders.sync(JSON.stringify({ ...body, here: await lastArea() }));
  last = key;
}

/** Mounted once: keeps the phone's side up to date while the app is open. Does nothing while both kinds are off. */
export function useReminderSync() {
  const session = useSession();
  const s = useReminderSettings();
  const visits = useVisits();
  const people = usePeople();
  const on = canRemind && !!session && (s.near || s.weekend);
  const q = useQuery({ queryKey: ["places"], queryFn: () => api<{ items: Place[] }>("/places"), enabled: on });
  const items = q.data?.items;
  useEffect(() => {
    if (!canRemind || !items || (!on && !last)) return;
    const run = (force: boolean) => { syncReminders(items, visits, people.places, force).catch((e: unknown) => console.warn("TripOS: reminders not updated", e instanceof Error ? e.message.slice(0, 120) : "")); };
    run(false);
    const sub = AppState.addEventListener("change", (st) => { if (st === "active" && on) run(true); });
    return () => sub.remove();
  }, [on, items, visits, people, s.near, s.weekend]);
}

/** Signed out: the phone stops watching and forgets the places. */
export async function forgetReminders() {
  last = "";
  setReminders(OFF);
  await reminders?.clear().catch(() => undefined);
}
