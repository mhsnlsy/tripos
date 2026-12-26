import { mediaReader } from "../modules/media-reader/src";
import { config } from "./config";
import type { SharedFile } from "./pending-share";
import { supabase } from "./supabase";

/** Headings the API looks for (apps/api/src/services/analyze.ts), so each place can say where it was found. */
const SPOKEN = "[Said in the video]";
const ON_SCREEN = "[On screen in the video]";

export const canReadMedia = mediaReader !== null;

export type MediaStep = "opening" | "screen" | "speech";
export interface MediaReading { spoken: string; onScreen: string; problems: string[]; seconds: number | null }

/** Reads a shared video or picture on the phone: on-screen text locally, speech through the TripOS API. */
export async function readMedia(file: SharedFile, onStep: (s: MediaStep) => void): Promise<MediaReading> {
  if (!mediaReader) throw new Error("Reading videos isn’t available on this device yet.");
  const out: MediaReading = { spoken: "", onScreen: "", problems: [], seconds: null };
  try {
    onStep("screen");
    if (file.mime.startsWith("image/")) {
      out.onScreen = await mediaReader.readImage(file.path);
      return out;
    }
    const video = await mediaReader.readVideo(file.path);
    out.onScreen = video.onScreenText;
    if (video.onScreenError) out.problems.push("Couldn’t read the words on screen this time, so only the speech was used.");
    out.seconds = Math.round(video.durationMs / 1000) || null;
    if (!video.audioPath || !video.audioMime) {
      out.problems.push("This video has no sound TripOS can read, so only the on-screen text was used.");
      return out;
    }
    onStep("speech");
    try {
      const token = (await supabase.auth.getSession()).data.session?.access_token;
      const res = await mediaReader.postFile(video.audioPath, `${config.apiUrl}/media/transcribe`, video.audioMime, {
        Accept: "application/json",
        ...(token && { Authorization: `Bearer ${token}` }),
        "X-Audio-Seconds": String(video.audioSeconds ?? 1),
      });
      const data = JSON.parse(res.body || "null") as { text?: string; message?: string } | null;
      if (res.status === 200) out.spoken = data?.text?.trim() ?? "";
      else out.problems.push(data?.message ?? "Couldn’t read the speech, so only the on-screen text was used.");
    } catch {
      out.problems.push("Couldn’t reach TripOS to read the speech, so only the on-screen text was used.");
    } finally {
      void mediaReader.forget(video.audioPath).catch(() => {});
    }
    return out;
  } finally {
    void mediaReader.forget(file.path).catch(() => {});
  }
}

/** The text sent for place finding: what came with the share, then the speech, then the on-screen words. */
export function composeShareText(shared: string, r: Pick<MediaReading, "spoken" | "onScreen">) {
  const parts = [shared.trim()];
  if (r.spoken.trim()) parts.push(`${SPOKEN}\n${r.spoken.trim().slice(0, 6000)}`);
  if (r.onScreen.trim()) parts.push(`${ON_SCREEN}\n${r.onScreen.trim()}`);
  return parts.filter(Boolean).join("\n\n").slice(0, 10000);
}

/**
 * For a shared TikTok link: opens the video on the phone and reads it like a shared file.
 * When the video can't be had, the caption alone still comes back. Returns null only when
 * nothing could be read; the share then goes on as a plain link, so it never fails because of this.
 * notes says what happened, without any of the post's content, so a failed read can be traced.
 */
export async function readTikTokLink(link: string, onStep: (s: MediaStep) => void) {
  if (!mediaReader) return null;
  onStep("opening");
  let failure = "";
  const got = await mediaReader.fetchTikTok(link).catch((e: unknown) => {
    failure = `reader failed: ${e instanceof Error ? e.message.slice(0, 120) : "unknown"}`;
    return null;
  });
  if (!got) return { pageUrl: null, details: "", reading: null, notes: failure };
  const reading = got.path ? await readMedia({ path: got.path, mime: "video/mp4" }, onStep).catch(() => null) : null;
  const caption = got.caption.trim();
  const author = got.author.trim();
  return {
    pageUrl: got.pageUrl || null,
    details: [caption && `Caption: ${caption}`, author && `By: @${author}`].filter(Boolean).join("\n"),
    reading,
    notes: [got.notes, got.path && !reading ? "video read failed" : ""].filter(Boolean).join("; "),
  };
}

/** At most this many pictures are read from one share, so a big gallery pick stays quick. */
export const MAX_SCREENSHOTS = 20;

/**
 * Reads several shared pictures (a batch of screenshots) one after another and joins their words into one text, so all
 * their places come back as one list. A picture that can't be read, or has no words, is counted and skipped.
 */
export async function readScreenshots(files: SharedFile[], onProgress: (done: number) => void) {
  const texts: string[] = [];
  let unreadable = 0;
  // Each picture gets a fair share of the 10,000 characters a share can carry.
  const budget = Math.max(400, Math.floor(9000 / Math.max(1, files.length)));
  for (const [i, f] of files.entries()) {
    try {
      const t = mediaReader ? (await mediaReader.readImage(f.path)).trim() : "";
      if (t) texts.push(`(${i + 1})\n${t.slice(0, budget)}`); else unreadable++;
    } catch { unreadable++; }
    finally { void mediaReader?.forget(f.path).catch(() => {}); }
    onProgress(i + 1);
  }
  return { onScreen: texts.join("\n\n"), unreadable, read: texts.length };
}
