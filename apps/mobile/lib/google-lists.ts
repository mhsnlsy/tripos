/**
 * Reads the lists a person exported from Google Maps (Google Takeout, "Saved"): one CSV per list, and for starred places
 * sometimes a GeoJSON file. Pure functions: no phone, no network, so the API's tests can run them too.
 *
 * The files name each place and link to it, but the CSVs carry no position. The link's first number hints at one (see
 * hintFromUrl), which is good enough to search around and not good enough to save.
 */

export interface LatLon { lat: number; lon: number }
/** One saved place as Google exported it. */
export interface GooglePlace {
  /** Google's id for the place when the link has one, else a stable stand-in made from the link or the name. */
  key: string;
  name: string;
  note: string | null;
  url: string | null;
  /** The real position, when the file gives one (a dropped pin, or the starred places file). */
  at: LatLon | null;
  /** Roughly where the place is: within 200 m for about half of the places, within 10 km for nearly all, sometimes wrong. */
  hint: LatLon | null;
  address: string | null;
}
export interface GoogleList { title: string; description: string | null; places: GooglePlace[] }
export interface GoogleExport {
  lists: GoogleList[];
  /** Lists with no rows at all, by name. */
  empty: string[];
  /** Saved rows that aren't places on the map (links, pictures, products). */
  notPlaces: number;
}
export interface ExportFile { path: string; text: string }

/** RFC 4180 CSV: quoted fields may hold commas, quotes and line breaks. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  const s = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (s[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
    } else if (ch === '"' && field === "") quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const isUrl = (v: string | undefined) => /^https?:\/\/\S+$/i.test((v ?? "").trim());
/** Whether a saved link is a place on Google Maps (and not a search result, a picture or an article). */
export function isMapsUrl(url: string): boolean {
  const m = /^https?:\/\/([^/?#]+)([^?#]*)/i.exec(url.trim());
  if (!m) return false;
  const host = m[1]!.toLowerCase(), path = m[2] ?? "";
  if (/^maps\.google\.(com|(com?\.)?[a-z]{2})$/.test(host) || host === "maps.app.goo.gl") return true;
  if (host === "goo.gl") return path.startsWith("/maps");
  return /^(www\.)?google\.(com|(com?\.)?[a-z]{2})$/.test(host) && /^\/maps(\/|$)/.test(path);
}

const decode = (s: string) => { try { return decodeURIComponent(s.replace(/\+/g, " ")); } catch { return s.replace(/\+/g, " "); } };
const point = (lat: number, lon: number): LatLon | null =>
  Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0) ? { lat, lon } : null;

/** A position written out in the link: a dropped pin, or a link that carries the place's own coordinates. */
export function positionFromUrl(url: string): LatLon | null {
  const num = "(-?\\d{1,3}(?:\\.\\d+)?)";
  const exact = new RegExp(`!3d${num}!4d${num}`).exec(url);
  if (exact) return point(Number(exact[1]), Number(exact[2]));
  const u = decode(url);
  const pin = new RegExp(`/maps/(?:search|place)/${num},\\s*${num}(?:[/?#]|$)`).exec(u) ?? new RegExp(`[?&](?:q|query|ll)=(?:loc:)?${num},\\s*${num}(?:&|$)`).exec(u);
  return pin ? point(Number(pin[1]), Number(pin[2])) : null;
}

/** The two numbers that name a place in a Google Maps link, "0x…:0x…". */
const featureId = (url: string) => /!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i.exec(decode(url))?.[1]?.toLowerCase() ?? null;
const cid = (url: string) => /[?&]cid=(\d+)/.exec(url)?.[1] ?? null;

/**
 * The first of those numbers is a cell on the globe (an S2 cell id). Checked against about 580 public links that also
 * carry coordinates: 54% were within 200 m of the place, 75% within 2.5 km, 95% within 9 km, and a few far off.
 */
export function hintFromUrl(url: string): LatLon | null {
  const hex = featureId(url)?.split(":")[0];
  if (!hex || hex.length < 12) return null;
  const id = BigInt(hex);
  const face = Number(id >> 61n);
  if (face > 5) return null;
  const order = [[0, 1, 3, 2], [0, 2, 3, 1], [3, 2, 0, 1], [3, 1, 0, 2]];
  const turn = [1, 0, 0, 3];
  let o = face & 1, i = 0, j = 0;
  for (let k = 0; k < 30; k++) {
    const pos = Number((id >> BigInt(59 - 2 * k)) & 3n);
    const ij = order[o]![pos]!;
    i = i * 2 + (ij >> 1); j = j * 2 + (ij & 1); o ^= turn[pos]!;
  }
  const uv = (n: number) => { const s = (n + 0.5) / 2 ** 30; return s >= 0.5 ? (4 * s * s - 1) / 3 : (1 - 4 * (1 - s) * (1 - s)) / 3; };
  const u = uv(i), v = uv(j);
  const [x, y, z] = ([[1, u, v], [-u, 1, v], [-u, -v, 1], [-1, -v, -u], [v, -1, -u], [v, u, -1]] as const)[face]!;
  const deg = 180 / Math.PI;
  return point(Math.atan2(z, Math.hypot(x, y)) * deg, Math.atan2(y, x) * deg);
}

const nameFromUrl = (url: string) => {
  const m = /\/maps\/place\/([^/@?]+)/.exec(url);
  const name = m ? decode(m[1]!).trim() : "";
  return name && !/^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/.test(name) ? name : "";
};
const clean = (s: string | undefined | null) => (s ?? "").replace(/\s+/g, " ").trim();
const noteOf = (...parts: (string | undefined)[]) => [...new Set(parts.map((p) => (p ?? "").trim()).filter(Boolean))].join("\n") || null;

function place(name: string, url: string, note: string | null, at: LatLon | null, address: string | null): GooglePlace | null {
  const title = (clean(name) || nameFromUrl(url)).slice(0, 200);
  const where = at ?? positionFromUrl(url);
  if (!title && !where) return null;
  const c = cid(url);
  const key = featureId(url) ?? (c ? `cid:${c}` : where ? `${where.lat.toFixed(5)},${where.lon.toFixed(5)}` : `name:${title.toLowerCase()}`);
  return { key: key.slice(0, 200), name: title || "İşaretlenen konum", note: note?.slice(0, 1000) ?? null, url: url || null, at: where, hint: where ?? hintFromUrl(url), address };
}

/** The list's name from its file name: "Takeout/Kaydedilenler/Gitmek istediklerim.csv" -> "Gitmek istediklerim". */
const listTitle = (path: string) => clean((path.split(/[/\\]/).pop() ?? "").replace(/\.(csv|json|geojson)$/i, "").replace(/\(\d+\)$/, "").normalize("NFC")).slice(0, 80) || "Google Haritalar";

function readCsv(file: ExportFile): { list: GoogleList; notPlaces: number } | null {
  const all = parseCsv(file.text);
  const filled = all.filter((r) => r.some((v) => v.trim()));
  // The header is the first line with several names and no link in it. Google writes it in the account's language, so the
  // columns are told apart by place: title first, then the note, the link, and the tags and comment after it.
  const named = filled.slice(0, 5).findIndex((r) => r.length >= 3 && r.some((v) => v.trim().toLowerCase() === "url"));
  const at = named >= 0 ? named : filled.findIndex((r) => r.length >= 3 && r.filter((v) => v.trim()).length >= 3 && !r.some(isUrl));
  if (at < 0) return null;
  const header = filled[at]!.map((h) => h.trim().toLowerCase());
  const rows = filled.slice(at + 1);
  const counts = header.map((_, i) => rows.filter((r) => isUrl(r[i])).length);
  const best = Math.max(...counts);
  const link = header.includes("url") ? header.indexOf("url") : best > 0 ? counts.indexOf(best) : -1;
  if (link < 1) return null;
  const tags = header.findIndex((h) => /^(tags?|etiket(ler)?)$/.test(h));
  const out: GooglePlace[] = [];
  let notPlaces = 0;
  for (const r of rows) {
    const url = clean(r[link]);
    if (url && !isMapsUrl(url)) { notPlaces++; continue; }
    const notes = r.filter((_, i) => i !== 0 && i !== link && i !== tags);
    const p = url || clean(r[0]) ? place(r[0] ?? "", url, noteOf(...notes), null, null) : null;
    if (p) out.push(p); else notPlaces++;
  }
  const description = at > 0 ? clean(filled[0]!.join(",")).slice(0, 1000) || null : null;
  return { list: { title: listTitle(file.path), description, places: out }, notPlaces };
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** The starred places file (GeoJSON, positions included). Older exports name the fields with capitals and spaces. */
function readGeoJson(file: ExportFile): { list: GoogleList; notPlaces: number } | null {
  let data: Json;
  try { data = obj(JSON.parse(file.text.replace(/^\uFEFF/, ""))); } catch { return null; }
  if (!Array.isArray(data.features)) return null;
  const out: GooglePlace[] = [];
  for (const f of data.features as unknown[]) {
    const p = obj(obj(f).properties);
    // Reviews come in the same shape; they aren't saved places.
    if ("five_star_rating_published" in p || "review_text_published" in p) return null;
    const url = str(p.google_maps_url) || str(p["Google Maps URL"]);
    if (!url || !isMapsUrl(url)) continue;
    const loc = obj(p.location ?? p.Location);
    const xy = obj(obj(f).geometry).coordinates;
    const where = Array.isArray(xy) ? point(Number(xy[1]), Number(xy[0])) : null;
    const made = place(str(loc.name) || str(loc["Business Name"]) || str(p.Title), url, noteOf(str(p.Comment)), where, clean(str(loc.address) || str(loc.Address)) || null);
    if (made) out.push(made);
  }
  return out.length ? { list: { title: listTitle(file.path), description: null, places: out }, notPlaces: 0 } : null;
}

/** Turns the files of an export into lists. Files that aren't saved lists are left out. */
export function readExport(files: ExportFile[]): GoogleExport {
  const lists = new Map<string, GoogleList>();
  const empty: string[] = [];
  let notPlaces = 0;
  for (const f of files) {
    const read = /\.(geo)?json$/i.test(f.path) ? readGeoJson(f) : readCsv(f);
    if (!read) continue;
    notPlaces += read.notPlaces;
    const { list } = read;
    if (!list.places.length) { if (!read.notPlaces) empty.push(list.title); continue; }
    // A long list can come in two files ("Liste.csv", "Liste(1).csv"); the same place twice in one list counts once.
    const have = lists.get(list.title) ?? { ...list, places: [] };
    const seen = new Set(have.places.map((p) => p.key));
    for (const p of list.places) if (!seen.has(p.key)) { seen.add(p.key); have.places.push(p); }
    lists.set(list.title, have);
  }
  return { lists: [...lists.values()].sort((a, b) => b.places.length - a.places.length), empty: empty.filter((t) => !lists.has(t)), notPlaces };
}

// ---- Names ----

/** A name as it is compared: no accents, capitals or punctuation. Turkish ı and i count as the same letter. */
export function plainName(s: string): string {
  return s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").toLowerCase().replace(/ı/g, "i").replace(/ß/g, "ss")
    .replace(/[’'`´]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}
/** Words that say what a place is or where, not which one. */
const GENERIC = new Set(("the a an of and ve de da at in cafe kafe coffee kahve kahvesi restaurant restoran lokanta lokantasi hotel otel otoparki museum muzesi muze "
  + "istanbul ankara izmir turkiye turkey fatih beyoglu besiktas kadikoy uskudar sisli tokyo kyoto osaka japan main store branch sube subesi merkez official").split(" "));
const bigrams = (s: string) => { const m = new Map<string, number>(); for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); m.set(g, (m.get(g) ?? 0) + 1); } return m; };
/** Shared letter pairs of two words, 0 to 1. */
function overlap(a: string, b: string): number {
  if (a.length < 2 || b.length < 2) return 0;
  const gb = bigrams(b);
  let shared = 0;
  for (const [g, n] of bigrams(a)) shared += Math.min(n, gb.get(g) ?? 0);
  return (2 * shared) / (a.length + b.length - 2);
}
/** One word spelled two ways ("saray", "sarayi"). Short words, numbers and other scripts differ on purpose. */
const sameWord = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 5 && /^[a-z]+$/.test(a + b) && overlap(a, b) >= 0.75);

/**
 * How alike two names are, 0 to 1. 0.9 and over: the same name, give or take a generic word or a spelling. Names that
 * are long and alike but differ in a number or a word ("Kapı 1", "Kapı 2") stay under that.
 */
export function nameLikeness(a: string, b: string): number {
  const x = plainName(a), y = plainName(b);
  if (!x || !y) return 0;
  const cx = x.replace(/ /g, ""), cy = y.replace(/ /g, "");
  if (cx === cy) return 1;
  const tx = x.split(" "), ty = y.split(" ");
  const core = (t: string[]) => t.filter((w) => !GENERIC.has(w)).join("");
  const kx = core(tx), ky = core(ty);
  if (kx.length >= 3 && kx === ky) return 0.95;
  if (tx.length === ty.length && tx.every((w, i) => sameWord(w, ty[i]!))) return 0.92;
  const [short, long] = tx.length <= ty.length ? [tx, ty] : [ty, tx];
  const within = short.join("").length >= 4 && short.every((w) => long.includes(w));
  return Math.min(0.89, Math.max(within ? 0.75 : 0, overlap(cx, cy)));
}
export const SAME_NAME = 0.9;

/** The same name without what Google's owners add after it: "Karaköy Güllüoğlu - Nadir Güllü" -> "Karaköy Güllüoğlu". */
export function shortName(name: string): string | null {
  const head = name.split(/\s+[-–—|/]\s+|\s*[|(（[,，]\s*/)[0]!.trim();
  return head.length >= 3 && head !== name.trim() ? head : null;
}

export function metresBetween(a: LatLon, b: LatLon): number {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** What kind of place its name says it is, for places the open map doesn't know. */
export function categoryFromName(name: string): string {
  const n = ` ${plainName(name)} `;
  const has = (re: RegExp) => re.test(n);
  if (has(/ (cafe|kafe|coffee|kahve\w*|bakery|firin\w*|pastane\w*|patisserie)\b|カフェ|珈琲|喫茶/)) return "cafe";
  if (has(/ (restaurant|restoran|lokanta\w*|kebap\w*|kebab\w*|kofte\w*|pide\w*|meyhane\w*|pizza\w*|ramen|sushi|izakaya|burger)\b|食堂|ラーメン|寿司|居酒屋/)) return "restaurant";
  if (has(/ (hotel|otel\w*|hostel|pansiyon\w*|inn|ryokan)\b|ホテル|旅館/)) return "hotel";
  if (has(/ (museum|muze\w*|gallery|galeri\w*)\b|美術館|博物館/)) return "museum";
  if (has(/ (cami\w*|mosque|kilise\w*|church|sinagog\w*|temple|shrine|sarayi|palace|kalesi|castle)\b|神社|寺/)) return "historic";
  if (has(/ (park\w*|garden|bahce\w*|koru\w*|orman\w*)\b|公園|庭園/)) return "nature";
  if (has(/ (plaj\w*|beach|koyu)\b|海水浴場/)) return "beach";
  if (has(/ (bar|pub)\b/)) return "bar";
  return "other";
}
