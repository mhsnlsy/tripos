/** Speech to text behind a provider-independent interface; Workers AI Whisper is the first adapter. */
import type { AiBinding } from "./extract";

export interface Transcriber {
  transcribe(audio: Uint8Array): Promise<{ text: string; language: string | null }>;
}

/** Audio the app sends: the sound track of a video the user shared, copied out on the phone without re-encoding. */
export const MAX_AUDIO_BYTES = 12 * 1024 * 1024;
export const MAX_AUDIO_SECONDS = 5 * 60;

function base64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}

/** Whisper repeats itself on music or silence ("Thank you. Thank you. ..."); collapse runs so it can't drown the rest. */
export function tidyTranscript(text: string): string {
  const sentences = text.replace(/\s+/g, " ").trim().split(/(?<=[.!?。！？])\s+/);
  const out: string[] = [];
  for (const s of sentences) if (s && s !== out[out.length - 1]) out.push(s);
  return out.join(" ").slice(0, 6000);
}

export function workersAiTranscriber(ai: AiBinding, model = "@cf/openai/whisper-large-v3-turbo"): Transcriber {
  return {
    async transcribe(audio) {
      const res = (await ai.run(model, { audio: base64(audio), vad_filter: true })) as { text?: unknown; transcription_info?: { language?: unknown } } | null;
      const text = typeof res?.text === "string" ? tidyTranscript(res.text) : "";
      const language = typeof res?.transcription_info?.language === "string" ? res.transcription_info.language : null;
      return { text, language };
    },
  };
}
