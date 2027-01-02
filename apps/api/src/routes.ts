import { describeDays } from "../../mobile/lib/plan";
import type { Context, Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "./env";
import { HttpError } from "./errors";
import { supabaseInsert, supabaseRpc, type Insert, type Rpc } from "./repositories/rpc";
import { analyze } from "./services/analyze";
import type { Fetcher } from "./services/content";
import { workersAiExtractor, type PlaceExtractor } from "./services/extract";
import { databaseGeocoderStore, searchPlaces, whereIs, type Area, type GeocoderStore } from "./services/geocode";
import { matchPlace } from "./services/match";
import { workersAiPlanner, type Planner } from "./services/plan";
import { dailyWeather } from "./services/weather";
import { MAX_AUDIO_BYTES, MAX_AUDIO_SECONDS, workersAiTranscriber, type Transcriber } from "./services/transcribe";

export interface RouteDeps {
  fetcher?: Fetcher;
  extractor?: PlaceExtractor;
  transcriber?: Transcriber;
  /** A null token calls the database anonymously (public share links). */
  rpc?: (token: string | null) => Rpc;
  insert?: (token: string) => Insert;
  pause?: (ms: number) => Promise<void>;
  geocoderStore?: GeocoderStore | null;
  planner?: Planner;
}

const text = (max: number) => z.string().trim().max(max);
const optional = (max: number) => text(max).nullish().transform((v) => v || null);
const date = z.iso.date().nullish().transform((v) => v ?? null);
const place = z.object({
  provider: z.literal("osm"),
  providerPlaceId: text(200).min(1),
  name: text(200).min(1),
  category: text(40).default("other"),
  address: optional(500),
  city: optional(200),
  country: optional(200),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
/** A place from the person's own Google Maps export. The open map may not have it, and then it has no position. */
const importedPlace = place.extend({ provider: z.literal("google"), latitude: place.shape.latitude.nullable(), longitude: place.shape.longitude.nullable() })
  .refine((p) => (p.latitude === null) === (p.longitude === null), { message: "Give both latitude and longitude, or neither" });
const point = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) });
const collectionBody = z.object({ title: text(80).min(1), description: optional(1000) });
const tripBody = z
  .object({ title: text(120).min(1), destination: optional(200), startsOn: date, endsOn: date, notes: optional(5000) })
  .refine((t) => !t.startsOn || !t.endsOn || t.endsOn >= t.startsOn, { message: "End date must not be before start date" });

const database = (c: Context<AppEnv>, deps: RouteDeps, token: string | null): Rpc => {
  if (deps.rpc) return deps.rpc(token);
  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = c.env;
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) throw new HttpError(503, "database_not_configured", "Database is not configured");
  return supabaseRpc(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, token);
};

const inserter = (c: Context<AppEnv>, deps: RouteDeps, token: string): Insert => {
  if (deps.insert) return deps.insert(token);
  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = c.env;
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) throw new HttpError(503, "database_not_configured", "Database is not configured");
  return supabaseInsert(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, token);
};

/** Share link tokens: 24-64 URL-safe characters (see database/migrations/0006_share_links.sql). */
export const shareToken = z.string().regex(/^[A-Za-z0-9_-]{24,64}$/);

/** Routes anyone can call, without an account. Mounted before the auth middleware. */
export function mountPublicRoutes(app: Hono<AppEnv>, deps: RouteDeps) {
  // A trip or collection its owner shared by link. Never cached, so turning a link off ends access at once.
  app.get("/shared/:token", async (c) => {
    c.header("Cache-Control", "no-store");
    c.header("X-Robots-Tag", "noindex");
    const token = shareToken.safeParse(c.req.param("token"));
    const data = token.success ? await database(c, deps, null)("get_shared", { p_token: token.data }) : null;
    if (data === null) throw new HttpError(404, "not_found", "This link was turned off or doesn’t exist.");
    return c.json(data);
  });

  // Who invites someone to a shared map, shown before they sign in. Never cached, so a cancelled or used invite stops at once.
  app.get("/map-invites/:token", async (c) => {
    c.header("Cache-Control", "no-store");
    c.header("X-Robots-Tag", "noindex");
    const token = shareToken.safeParse(c.req.param("token"));
    const data = token.success ? await database(c, deps, null)("peek_map_invite", { p_token: token.data }) : null;
    if (data === null) throw new HttpError(404, "not_found", "This invite was used, cancelled or has expired.");
    return c.json(data);
  });

  // The coming days' rain and temperature around a place, for the weekend suggestion. It needs no account because the
  // phone asks when its Friday reminder fires, with nobody signed in or looking.
  app.get("/weather", async (c) => {
    const number = (min: number, max: number) => z.string().min(1).transform(Number).pipe(z.number().min(min).max(max));
    const q = z.object({ lat: number(-90, 90), lon: number(-180, 180), offset: number(-840, 840).optional() }).safeParse(c.req.query());
    if (!q.success) throw new HttpError(400, "invalid_request", "lat and lon are needed");
    try {
      const days = await dailyWeather(deps.fetcher ?? ((u, i) => fetch(u, i)), q.data.lat, q.data.lon, q.data.offset ?? 0);
      c.header("Cache-Control", "public, max-age=1800");
      return c.json({ days, credit: "MET Norway", creditUrl: "https://api.met.no/" });
    } catch (err) {
      console.error(c.get("requestId"), "weather failed", err);
      throw new HttpError(503, "weather_unavailable", "The forecast is unavailable right now.");
    }
  });
}

export function mountRoutes(app: Hono<AppEnv>, deps: RouteDeps) {
  const rpc = (c: Context<AppEnv>): Rpc => database(c, deps, c.req.header("Authorization")!.replace(/^Bearer\s+/i, ""));
  const fetcher = (): Fetcher => deps.fetcher ?? ((u, i) => fetch(u, i));
  /** Place search with the shared cache and request queue when they're set up. */
  const geocoder = (c: Context<AppEnv>) => {
    const store = deps.geocoderStore !== undefined ? deps.geocoderStore : databaseGeocoderStore(rpc(c), c.env.GEOCODER_SECRET);
    const config = { store, pause: deps.pause, nominatimUrl: c.env.NOMINATIM_URL, photonUrl: c.env.PHOTON_URL };
    return { search: (q: string, area?: Area) => searchPlaces(fetcher(), q, config, area), whereIs: (p: { lat: number; lon: number }) => whereIs(fetcher(), p.lat, p.lon, config), searchGapMs: store ? 0 : undefined };
  };
  const id = (c: Context<AppEnv>, name = "id") => {
    const r = z.uuid().safeParse(c.req.param(name));
    if (!r.success) throw new HttpError(404, "not_found", "Not found");
    return r.data;
  };
  const body = async <S extends z.ZodType>(c: Context<AppEnv>, schema: S): Promise<z.output<S>> => {
    const r = schema.safeParse(await c.req.json().catch(() => null));
    if (!r.success) throw new HttpError(400, "invalid_request", r.error.issues.map((i) => i.message).join("; "));
    return r.data;
  };
  const found = <T>(v: T | null): T => {
    if (v === null) throw new HttpError(404, "not_found", "Not found");
    return v;
  };

  app.get("/home", async (c) => c.json(await rpc(c)("get_home")));

  // Speech in a video the user shared from their phone. The app copies the sound track out on the device
  // and sends only that; nothing is stored, and the text comes back for the user to send as a share.
  app.post("/media/transcribe", async (c) => {
    const type = (c.req.header("Content-Type") ?? "").split(";")[0]!.trim().toLowerCase();
    if (!/^audio\/(mp4|m4a|x-m4a|aac|mpeg|ogg|webm|wav|x-wav|3gpp|amr)$/.test(type))
      throw new HttpError(415, "unsupported_media", "Send the sound as audio (for example audio/mp4)");
    const declared = Number(c.req.header("Content-Length") ?? "0");
    if (declared > MAX_AUDIO_BYTES) throw new HttpError(413, "too_large", "This video is too long to read. Try one under 5 minutes.");
    const audio = new Uint8Array(await c.req.arrayBuffer());
    if (audio.byteLength > MAX_AUDIO_BYTES) throw new HttpError(413, "too_large", "This video is too long to read. Try one under 5 minutes.");
    if (audio.byteLength < 1000) throw new HttpError(400, "invalid_request", "The sound track is empty");
    const said = Number(c.req.header("X-Audio-Seconds"));
    // Count at least what the size implies (about 128 kbit/s), so a wrong header can't stretch the daily allowance.
    const seconds = Math.max(1, Math.ceil(Math.max(Number.isFinite(said) ? said : 0, audio.byteLength / 16000)));
    if (seconds > MAX_AUDIO_SECONDS) throw new HttpError(413, "too_long", "This video is too long to read. Try one under 5 minutes.");
    const transcriber = deps.transcriber ?? (c.env.AI ? workersAiTranscriber(c.env.AI) : null);
    if (!transcriber) throw new HttpError(503, "transcription_not_configured", "Reading speech is not configured");
    const allowed = await rpc(c)<boolean>("use_transcription", { p_seconds: seconds });
    if (!allowed) throw new HttpError(429, "rate_limited", "You've reached today's limit for reading videos. Try again tomorrow.");
    try {
      return c.json(await transcriber.transcribe(audio));
    } catch (err) {
      console.error(c.get("requestId"), "transcription failed", err);
      throw new HttpError(502, "transcription_unavailable", "Couldn't read the speech right now. You can still send the on-screen text.");
    }
  });

  app.get("/analyses/:id/results", async (c) => c.json(found(await rpc(c)("get_analysis", { p_job: id(c) }))));
  app.post("/analyses/:id/run", async (c) => {
    const job = id(c);
    const { extraText } = await body(c, z.object({ extraText: optional(10000) }));
    const db = rpc(c);
    const extractor = deps.extractor ?? (c.env.AI ? workersAiExtractor(c.env.AI) : null);
    if (!extractor) throw new HttpError(503, "analysis_not_configured", "Place detection is not configured");
    const start = await db<{ kind: string; url: string | null; text: string | null; platform: string }>("start_analysis", { p_job: job });
    if (start.kind === "not_found") throw new HttpError(404, "not_found", "Not found");
    if (start.kind === "rate_limited") throw new HttpError(429, "rate_limited", "You've reached today's analysis limit. Try again tomorrow.");
    if (start.kind === "run") {
      const out = await analyze(
        { fetcher: fetcher(), extractor, pause: deps.pause, ...geocoder(c) },
        { url: start.url, platform: start.platform, texts: [start.text, extraText] },
      ).catch((err) => {
        console.error(c.get("requestId"), err);
        return { status: "failed" as const, error: "unexpected", source: {}, candidates: [] };
      });
      await db("complete_analysis", { p_job: job, p_status: out.status, p_error: out.error, p_source: out.source, p_candidates: out.candidates });
    }
    return c.json(found(await db("get_analysis", { p_job: job })));
  });

  app.post("/candidates/:id", async (c) => {
    const b = await body(c, z.discriminatedUnion("decision", [
      z.object({ decision: z.literal("save"), place, collectionId: z.uuid().nullish() }),
      z.object({ decision: z.enum(["reject", "restore"]) }),
    ]));
    return c.json(await rpc(c)("decide_candidate", {
      p_candidate: id(c), p_decision: b.decision,
      p_place: b.decision === "save" ? b.place : null,
      p_collection: b.decision === "save" ? (b.collectionId ?? null) : null,
    }));
  });

  app.get("/places/search", async (c) => {
    const q = c.req.query("q")?.trim() ?? "";
    if (q.length < 2 || q.length > 200) throw new HttpError(400, "invalid_request", "Type at least two characters");
    try {
      return c.json({ items: await geocoder(c).search(q) });
    } catch {
      throw new HttpError(503, "search_unavailable", "Place search is unavailable right now. Try again in a minute.");
    }
  });
  // One place of a Google Maps export, looked up on the open map. The app asks for one at a time, so a long import never
  // holds more than one turn in the search queue that everyone shares.
  app.post("/places/match", async (c) => {
    const b = await body(c, z.object({ key: text(200).min(1), name: text(200).min(1), at: point.nullish(), hint: point.nullish(), address: optional(500) }));
    const g = geocoder(c);
    try {
      return c.json(await matchPlace(g.search, g.whereIs, { ...b, at: b.at ?? null, hint: b.hint ?? null }));
    } catch (err) {
      console.error(c.get("requestId"), "match failed", err);
      throw new HttpError(503, "search_unavailable", "Place search is unavailable right now. Try again in a minute.");
    }
  });
  app.get("/places", async (c) => c.json({ items: await rpc(c)("saved_places") }));
  app.get("/places/:id", async (c) => c.json(found(await rpc(c)("get_place", { p_id: id(c) }))));
  app.patch("/places/:id", async (c) => {
    const b = await body(c, z.object({ note: optional(2000) }));
    await rpc(c)("edit_place_note", { p_id: id(c), p_note: b.note });
    return c.body(null, 204);
  });
  app.post("/places", async (c) => {
    const b = await body(c, z.object({ place: z.union([place, importedPlace]), collectionId: z.uuid().nullish() }));
    return c.json(await rpc(c)("save_place", { p_place: b.place, p_collection: b.collectionId ?? null }), 201);
  });

  app.get("/collections", async (c) => c.json({ items: await rpc(c)("list_collections") }));
  app.post("/collections", async (c) => {
    const b = await body(c, collectionBody);
    return c.json({ id: await rpc(c)("save_collection", { p_id: null, p_title: b.title, p_description: b.description }) }, 201);
  });
  app.get("/collections/:id", async (c) => c.json(found(await rpc(c)("get_collection", { p_id: id(c) }))));
  app.put("/collections/:id", async (c) => {
    const b = await body(c, collectionBody);
    return c.json({ id: await rpc(c)("save_collection", { p_id: id(c), p_title: b.title, p_description: b.description }) });
  });
  app.delete("/collections/:id", async (c) => {
    await rpc(c)("delete_collection", { p_id: id(c) });
    return c.body(null, 204);
  });
  // Adds a place already in the person's library to one of their collections. A place already there is not an error.
  app.post("/collections/:id/places", async (c) => {
    const b = await body(c, z.object({ placeId: z.uuid() }));
    const token = c.req.header("Authorization")!.replace(/^Bearer\s+/i, "");
    try {
      await inserter(c, deps, token)("collection_places", { collection_id: id(c), place_id: b.placeId });
    } catch (e) {
      if (!(e instanceof HttpError && e.status === 409)) throw e;
    }
    return c.body(null, 204);
  });
  app.patch("/collections/:id/places/:placeId", async (c) => {
    const b = await body(c, z.object({ note: optional(1000) }));
    await rpc(c)("edit_collection_place", { p_collection: id(c), p_place: id(c, "placeId"), p_note: b.note, p_remove: false });
    return c.body(null, 204);
  });
  app.delete("/collections/:id/places/:placeId", async (c) => {
    await rpc(c)("edit_collection_place", { p_collection: id(c), p_place: id(c, "placeId"), p_note: null, p_remove: true });
    return c.body(null, 204);
  });

  const tripArgs = (tripId: string | null, b: z.output<typeof tripBody>) => ({
    p_id: tripId, p_title: b.title, p_destination: b.destination, p_starts: b.startsOn, p_ends: b.endsOn, p_notes: b.notes,
  });
  app.get("/trips", async (c) => c.json({ items: await rpc(c)("list_trips") }));
  app.post("/trips", async (c) => c.json({ id: await rpc(c)("save_trip", tripArgs(null, await body(c, tripBody))) }, 201));
  app.get("/trips/:id", async (c) => c.json(found(await rpc(c)("get_trip", { p_id: id(c) }))));
  app.put("/trips/:id", async (c) => c.json({ id: await rpc(c)("save_trip", tripArgs(id(c), await body(c, tripBody))) }));
  app.delete("/trips/:id", async (c) => {
    await rpc(c)("delete_trip", { p_id: id(c) });
    return c.body(null, 204);
  });
  app.post("/trips/:id/days", async (c) => {
    await rpc(c)("add_trip_day", { p_trip: id(c) });
    return c.body(null, 204);
  });
  app.post("/trip-days/:id/places", async (c) => {
    const b = await body(c, z.object({ placeId: z.uuid() }));
    await rpc(c)("add_trip_place", { p_day: id(c), p_place: b.placeId });
    return c.body(null, 204);
  });
  app.put("/trip-days/:id/order", async (c) => {
    const b = await body(c, z.object({ itemIds: z.array(z.uuid()).min(1).max(200) }));
    await rpc(c)("order_trip_day", { p_day: id(c), p_items: b.itemIds });
    return c.body(null, 204);
  });
  app.patch("/trip-items/:id/plan", async (c) => {
    const b = await body(c, z.object({
      startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a 24-hour time like 09:30").nullable(),
      minutes: z.number().int().min(5).max(1440).nullable(),
      dayId: z.uuid().nullish(),
    }));
    await rpc(c)("plan_trip_place", { p_item: id(c), p_start: b.startTime, p_minutes: b.minutes, p_day: b.dayId ?? null });
    return c.body(null, 204);
  });
  app.patch("/trip-items/:id", async (c) => {
    const b = await body(c, z.object({ action: z.enum(["up", "down", "remove", "note"]), note: optional(1000) }));
    await rpc(c)("edit_trip_place", { p_item: id(c), p_action: b.action, p_note: b.note });
    return c.body(null, 204);
  });

  // Ideas for a trip: places to visit at its destination (each one found on the map) and, for a country, the cities to see.
  const planner = (c: Context<AppEnv>): Planner => {
    if (deps.planner) return deps.planner;
    if (!c.env.AI) throw new HttpError(503, "planner_not_configured", "Trip ideas are not configured");
    const g = geocoder(c);
    return workersAiPlanner(c.env.AI, g.search, deps.pause ?? ((ms) => new Promise((r) => setTimeout(r, ms))), g.searchGapMs ?? 1100);
  };
  type TripStop = { itemId: string; id: string; name: string; city: string | null; address: string | null; latitude: number | null; longitude: number | null };
  type TripData = { destination: string | null; title: string; startsOn: string | null; endsOn: string | null; days: { places: TripStop[] }[] };
  const tripLength = (t: TripData) => {
    if (!t.startsOn || !t.endsOn || t.endsOn < t.startsOn) return null;
    return Math.round((Date.parse(t.endsOn) - Date.parse(t.startsOn)) / 86_400_000) + 1;
  };
  app.get("/trips/:id/ideas", async (c) => {
    const trip = found(await rpc(c)<TripData | null>("get_trip", { p_id: id(c) }));
    const city = c.req.query("city")?.trim().slice(0, 80) || null;
    const destination = (trip.destination || trip.title).trim();
    try {
      return c.json(await planner(c).ideas(destination, { city, days: tripLength(trip), skip: trip.days.flatMap((d) => d.places.map((p) => p.name)) }));
    } catch (err) {
      if (err instanceof HttpError) throw err;
      console.error(c.get("requestId"), "ideas failed", err);
      throw new HttpError(502, "ideas_unavailable", "Couldn’t come up with ideas right now. Try again in a minute.");
    }
  });
  // How to get between the trip's cities and around each one. Suggestions for the user to check, not bookings or timetables.
  app.get("/trips/:id/travel-tips", async (c) => {
    const trip = found(await rpc(c)<TripData | null>("get_trip", { p_id: id(c) }));
    // The bases the trip sleeps in, in day order: Shibuya and Chuo are both Tokyo, so the legs are between real stays.
    const cities: string[] = [];
    for (const k of describeDays(trip.days.map((d) => d.places))) {
      if (k.kind === "stay" && k.base && cities[cities.length - 1] !== k.base) cities.push(k.base);
    }
    if (!cities.length) return c.json({ cities: [], legs: [] });
    try {
      return c.json(await planner(c).travelTips(trip.destination, cities));
    } catch (err) {
      if (err instanceof HttpError) throw err;
      console.error(c.get("requestId"), "travel tips failed", err);
      throw new HttpError(502, "tips_unavailable", "Couldn’t get travel tips right now. Try again in a minute.");
    }
  });

  // Share links: one read-only link per trip or collection, which the owner turns on or off.
  const shareBody = z.object({ enabled: z.boolean() });
  for (const [path, kind] of [["/trips/:id/share", "trip"], ["/collections/:id/share", "collection"]] as const) {
    const target = (c: Context<AppEnv>) => (kind === "trip" ? { p_trip: id(c), p_collection: null } : { p_trip: null, p_collection: id(c) });
    app.get(path, async (c) => c.json({ token: await rpc(c)<string | null>("get_share_link", target(c)) }));
    app.put(path, async (c) => {
      const b = await body(c, shareBody);
      return c.json({ token: await rpc(c)<string | null>("set_share_link", { ...target(c), p_enabled: b.enabled }) });
    });
  }

  // Shared maps: two people, one map. Places go onto it from the caller's own library, as copies. Who may do what is
  // decided by the database functions (database/migrations/0013_shared_maps.sql); someone not on the map gets a 404.
  const memberName = text(40).min(1);
  const mapTitle = text(80).min(1);
  app.get("/maps", async (c) => c.json({ items: await rpc(c)("list_shared_maps") }));
  app.post("/maps", async (c) => {
    const b = await body(c, z.object({ title: mapTitle, name: memberName }));
    return c.json({ id: await rpc(c)("create_shared_map", { p_title: b.title, p_name: b.name }) }, 201);
  });
  app.post("/maps/join", async (c) => {
    const b = await body(c, z.object({ token: shareToken, name: memberName }));
    return c.json({ id: await rpc(c)("join_shared_map", { p_token: b.token, p_name: b.name }) });
  });
  app.get("/maps/:id", async (c) => c.json(found(await rpc(c)("get_shared_map", { p_map: id(c) }))));
  app.patch("/maps/:id", async (c) => {
    const b = await body(c, z.object({ title: mapTitle }));
    await rpc(c)("rename_shared_map", { p_map: id(c), p_title: b.title });
    return c.body(null, 204);
  });
  app.put("/maps/:id/invite", async (c) => {
    const b = await body(c, z.object({ enabled: z.boolean() }));
    return c.json({ token: await rpc(c)<string | null>("set_map_invite", { p_map: id(c), p_enabled: b.enabled }) });
  });
  // Leaving, or the owner removing the other person (memberId).
  app.post("/maps/:id/leave", async (c) => {
    const b = await body(c, z.object({ memberId: z.uuid().nullish() }));
    await rpc(c)("leave_shared_map", { p_map: id(c), p_member: b.memberId ?? null });
    return c.body(null, 204);
  });
  app.post("/maps/:id/places", async (c) => {
    const b = await body(c, z.object({ placeIds: z.array(z.uuid()).min(1).max(200) }));
    return c.json({ added: await rpc(c)<number>("add_to_shared_map", { p_map: id(c), p_places: b.placeIds }) });
  });
  app.patch("/maps/:id/places/:placeId", async (c) => {
    const b = await body(c, z.object({ visited: z.boolean() }));
    await rpc(c)("edit_shared_map_place", { p_map: id(c), p_place: id(c, "placeId"), p_action: b.visited ? "visited" : "unvisited" });
    return c.body(null, 204);
  });
  app.delete("/maps/:id/places/:placeId", async (c) => {
    await rpc(c)("edit_shared_map_place", { p_map: id(c), p_place: id(c, "placeId"), p_action: "remove" });
    return c.body(null, 204);
  });

  app.delete("/account", async (c) => {
    await rpc(c)("delete_my_account");
    return c.body(null, 204);
  });
}
