import { requireOptionalNativeModule } from "expo";

/** What the phone keeps for the reminders while TripOS is closed. Places are only those not marked as visited. */
export interface ReminderSync {
  near: boolean; weekend: boolean; apiUrl: string;
  /** Left out when the app doesn't know it; the phone then keeps the last one. */
  here?: { lat: number; lon: number };
  places: { id: string; name: string; label: string; city: string | null; from: string | null; lat: number; lon: number; indoor: boolean; stay: boolean }[];
  /** Test builds only: a shorter stay, and no quiet hours. */
  dwellMs?: number; anyHour?: boolean;
}
export interface WeekendPick { id: string; date: string | null; wet: boolean | null; maxC: number | null; weekend: string }

interface RemindersModule {
  sync(json: string): Promise<void>;
  status(): { canNotify: boolean; canWatch: boolean; watching: number; muted: number };
  unmuteAll(): Promise<void>;
  weekend(anyDay: boolean): Promise<WeekendPick | null>;
  tryNear(): Promise<boolean>;
  tryWeekend(): Promise<boolean>;
  clear(): Promise<void>;
}

/** Android only for now; null elsewhere, and the app then leaves the reminders out. */
export const reminders = requireOptionalNativeModule<RemindersModule>("Reminders");
