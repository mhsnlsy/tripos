import { requireOptionalNativeModule } from "expo";

export interface SharedPayload {
  text: string | null;
  subject: string | null;
  /** A shared video, picture or exported list (content:// address, readable only while this share lasts). */
  uri?: string | null;
  mimeType?: string | null;
  /** Several shared pictures at once (content:// addresses), such as a batch of screenshots. */
  uris?: string[] | null;
}

interface ShareIntentModule {
  getInitialShare(): SharedPayload | null;
  addListener(event: "onShare", listener: (p: SharedPayload) => void): { remove(): void };
}

// Missing on iOS and web for now: there the functions below do nothing.
const native = requireOptionalNativeModule<ShareIntentModule>("ShareIntent");

/** What another app shared when it opened TripOS, if anything. Returns it once. */
export function getInitialShare(): SharedPayload | null {
  try { return native?.getInitialShare() ?? null; } catch { return null; }
}

/** Calls back whenever something is shared to TripOS while it is already open. */
export function onShare(listener: (p: SharedPayload) => void): () => void {
  const sub = native?.addListener("onShare", listener);
  return () => sub?.remove();
}
