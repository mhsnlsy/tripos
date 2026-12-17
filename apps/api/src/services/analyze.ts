import { gatherContent, type Fetcher } from "./content";
import type { PlaceExtractor } from "./extract";
import { searchPlaces, type PlaceMatch } from "./geocode";

const fold = (s: string) => s.toLocaleLowerCase("en").normalize("NFKD").replace(/\p{M}/gu, "").replace(/ı/g, "i").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function confidenceFor(name: string, modelConfidence: number, matches: PlaceMatch[]): "high" | "medium" | "low" {
  const top = matches[0];
  if (!top || modelConfidence < 0.5) return "low";
  const a = fold(name), b = fold(top.name);
  return (a.includes(b) || b.includes(a)) && modelConfidence >= 0.75 ? "high" : "medium";
}

/** Headings the apps put before text read from a shared video, so evidence can say where a name came from. */
export const SECTION_SPOKEN = "[Said in the video]";
export const SECTION_ON_SCREEN = "[On screen in the video]";

export function evidenceType(quote: string, text: string, fallback: string): string {
  const q = fold(quote);
  if (!q) return fallback;
  const parts = text.split(/^(\[Said in the video\]|\[On screen in the video\])$/m);
  for (let i = 1; i < parts.length; i += 2) {
    if (fold(parts[i + 1] ?? "").includes(q)) return parts[i] === SECTION_SPOKEN ? "transcript" : "on_screen_text";
  }
  return fallback;
}

export interface AnalysisOutcome {
  status: "completed" | "partial" | "needs_input" | "failed";
  error: string | null;
  source: { title: string | null; author: string | null; image: string | null };
  candidates: unknown[];
}

export async function analyze(
  deps: {
    fetcher: Fetcher; extractor: PlaceExtractor; pause?: (ms: number) => Promise<void>;
    /** Place search; when it queues requests itself (shared slots), set searchGapMs to 0. */
    search?: (q: string) => Promise<PlaceMatch[]>; searchGapMs?: number;
  },
  input: { url: string | null; platform: string; texts: (string | null | undefined)[] },
): Promise<AnalysisOutcome> {
  const pause = deps.pause ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const search = deps.search ?? ((q: string) => searchPlaces(deps.fetcher, q));
  // Without a shared queue, keep to Nominatim's one request a second within this analysis at least.
  const gap = deps.searchGapMs ?? 1100;
  const wait = async () => { if (gap > 0) await pause(gap); };
  const { text, ...source } = await gatherContent(deps.fetcher, input.url, input.platform, input.texts);
  if (text.trim().length < 8) return { status: "needs_input", error: "no_readable_content", source, candidates: [] };

  let places;
  try {
    places = await deps.extractor.extract(text);
  } catch {
    return { status: "failed", error: "extraction_unavailable", source, candidates: [] };
  }
  if (!places.length) return { status: "needs_input", error: "no_places_found", source, candidates: [] };

  const candidates = [];
  let unresolved = 0;
  for (const [i, p] of places.entries()) {
    if (i > 0) await wait();
    let matches: PlaceMatch[] = [];
    try {
      matches = await search([p.name, p.city, p.country].filter(Boolean).join(", "));
      if (!matches.length && (p.city || p.country)) {
        await wait();
        matches = await search([p.name, p.city].filter(Boolean).join(" "));
      }
    } catch { /* shown to the user as unresolved; they can search by hand */ }
    if (!matches.length) unresolved++;
    candidates.push({
      name: p.name, category: p.category, city: p.city, country: p.country,
      confidenceLevel: confidenceFor(p.name, p.confidence, matches),
      evidence: [{ type: evidenceType(p.evidence, text, input.url ? "metadata" : "caption"), description: p.evidence }],
      matches: matches.slice(0, 3),
    });
  }
  return { status: unresolved ? "partial" : "completed", error: null, source, candidates };
}
