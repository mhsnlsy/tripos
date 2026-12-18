import { requireOptionalNativeModule } from "expo";

export interface VideoReading {
  durationMs: number;
  /** Distinct lines of text seen on screen, in the order they first appeared. */
  onScreenText: string;
  /** Set when the on-screen text couldn't be read (for example, the text model isn't on the phone yet). */
  onScreenError?: string | null;
  /** The sound track, copied out without re-encoding; null when the video has none the app can copy. */
  audioPath: string | null;
  audioMime: string | null;
  audioSeconds: number | null;
}

interface MediaReaderModule {
  copyToCache(uri: string, mimeType: string | null): Promise<string>;
  readVideo(path: string): Promise<VideoReading>;
  readImage(path: string): Promise<string>;
  postFile(path: string, url: string, contentType: string, headers: Record<string, string>): Promise<{ status: number; body: string }>;
  /**
   * Opens a TikTok link's public page on the phone and downloads the video into TripOS's cache.
   * path is null when only the caption could be read; notes says what happened at each step.
   */
  fetchTikTok(link: string): Promise<{ path: string | null; caption: string; author: string; pageUrl: string; notes?: string }>;
  forget(path: string): Promise<boolean>;
}

// Android only for now; elsewhere `mediaReader` is null and the app offers text and links only.
export const mediaReader = requireOptionalNativeModule<MediaReaderModule>("MediaReader");
