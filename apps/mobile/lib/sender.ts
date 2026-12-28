export const MAX_NAME = 40;
export const cleanName = (name: string) => name.trim().replace(/\s+/g, " ").slice(0, MAX_NAME);

/**
 * The sender in messages copied from a chat app ("[19:20, 28.12.2026] Ayşe: Karaköy'de…"), when all of them are from one
 * person. Null otherwise: a name is never guessed from the words of a message.
 */
export function senderOf(text: string | null): string | null {
  const names = new Set<string>();
  for (const m of (text ?? "").matchAll(/^\s*\[[^\]\n]*\d{1,2}[:.]\d{2}[^\]\n]*\]\s*([^:\n]{1,40}):\s/gm)) names.add(cleanName(m[1]!));
  const [only] = names;
  // Someone not in the phone's contacts shows as a number, which is not a name to keep.
  return names.size === 1 && only && !/^[~+\d][\d\s()-]*$/.test(only) ? only.replace(/^~\s*/, "") : null;
}
