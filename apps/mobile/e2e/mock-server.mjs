/* global process, Buffer, URL, console, setTimeout */
// A stand-in for Supabase Auth and the TripOS API, for the Android end-to-end test on CI.
// Keeps everything in memory and logs each request as one JSON line to the file given as argv[2].
import { createServer } from "node:http";
import { appendFileSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const LOG = process.argv[2] ?? "mock-requests.log";
const COVER = readFileSync(new URL("./cover.jpg", import.meta.url));
const COVER_URL = "http://127.0.0.1:8787/e2e/cover.jpg";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const now = () => Math.floor(Date.now() / 1000);
// Anyone can sign in with any address; each address is an account of its own.
const FIRST = "e2e@tripos.test";
const users = new Map();
const userOf = (email) => {
  if (!users.has(email)) users.set(email, { id: `00000000-0000-4000-8000-${String(users.size + 1).padStart(12, "0")}`, aud: "authenticated", role: "authenticated", email, app_metadata: { provider: "email" }, user_metadata: {}, created_at: new Date().toISOString() });
  return users.get(email);
};
userOf(FIRST);
const jwt = (user) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: user.id, aud: "authenticated", role: "authenticated", email: user.email, exp: now() + 3600, iat: now() })}.sig`;
const session = (user) => ({ access_token: jwt(user), token_type: "bearer", expires_in: 3600, expires_at: now() + 3600, refresh_token: `refresh-${user.email}`, user });
const caller = (req) => { try { return userOf(JSON.parse(Buffer.from(req.headers.authorization.split(".")[1], "base64url").toString()).email); } catch { return null; } };

const MATCHES = {
  "Namlı Gurme": { provider: "osm", providerPlaceId: "node/1", name: "Namlı Gurme", category: "restaurant", address: "Rıhtım Cd. 1, Karaköy", city: "Istanbul", country: "Türkiye", latitude: 41.0227, longitude: 28.9771 },
  "Karaköy Güllüoğlu": { provider: "osm", providerPlaceId: "node/2", name: "Karaköy Güllüoğlu", category: "cafe", address: "Mumhane Cd. 171, Karaköy", city: "Istanbul", country: "Türkiye", latitude: 41.0222, longitude: 28.9772 },
  "Galata Tower": { provider: "osm", providerPlaceId: "node/3", name: "Galata Tower", category: "viewpoint", address: "Bereketzade, Galata", city: "Istanbul", country: "Türkiye", latitude: 41.0256, longitude: 28.9742 },
};
const HAGIA_SOPHIA = { provider: "osm", providerPlaceId: "way/4", name: "Hagia Sophia", category: "attraction", address: "Sultanahmet", city: "Istanbul", country: "Türkiye", latitude: 41.0086, longitude: 28.9802 };
// What one account holds. `state` is the caller's during a request (requests are handled one at a time); without a
// sign-in it is the first account's, whose share link the test opens.
const states = new Map();
const stateOf = (email) => { if (!states.has(email)) states.set(email, { analyses: new Map(), places: new Map(), collections: new Map(), trips: new Map(), shares: new Map() }); return states.get(email); };
let state = stateOf(FIRST), me = null;

// Shared maps, with the same answers as database/migrations/0013_shared_maps.sql. The real rules are tested against a
// real database (database/tests/20_shared_maps.sql and apps/api/test/maps.integration.test.ts).
const maps = new Map();
const NOPE = [404, { message: "Not found" }];
const memberOf = (id) => maps.get(id)?.members.find((m) => m.user === me?.id);
const pinOut = (m, p) => ({ ...p, addedBy: m.members.find((x) => x.user === p.addedBy)?.id ?? null, visitedBy: m.members.find((x) => x.user === p.visitedBy)?.id ?? null, providerPlaceId: undefined });
const drop = (m, member) => {
  m.members = m.members.filter((x) => x !== member); m.invite = null;
  if (!m.members.length) maps.delete(m.id); else if (member.owner) m.members[0].owner = true;
};
const mapRoutes = [
  ["GET", /^\/v1\/map-invites\/([^/]+)$/, ([t]) => { const m = [...maps.values()].find((x) => x.invite === t); return m ? [200, { title: m.title, from: m.members.find((x) => x.owner).name }] : NOPE; }],
  ["GET", /^\/v1\/maps$/, () => [200, { items: [...maps.values()].filter((m) => memberOf(m.id)).map((m) => ({ id: m.id, title: m.title, placeCount: m.places.length, members: m.members.map((x) => ({ name: x.name, me: x.user === me.id })) })) }]],
  ["POST", /^\/v1\/maps$/, (_m, body) => { const m = { id: randomUUID(), title: body.title, invite: null, places: [], members: [{ id: randomUUID(), user: me.id, name: body.name, owner: true }] }; maps.set(m.id, m); return [201, { id: m.id }]; }],
  ["POST", /^\/v1\/maps\/join$/, (_m, body) => {
    const m = [...maps.values()].find((x) => x.invite === body.token); if (!m) return NOPE;
    if (!memberOf(m.id)) { m.members.push({ id: randomUUID(), user: me.id, name: body.name, owner: false }); m.invite = null; }
    return [200, { id: m.id }];
  }],
  ["GET", /^\/v1\/maps\/([0-9a-f-]{36})$/, ([id]) => { const x = memberOf(id), m = maps.get(id); return x ? [200, { id, title: m.title, owner: x.owner, invite: x.owner ? m.invite : null, members: m.members.map(({ user, ...r }) => ({ ...r, me: user === me.id })), places: [...m.places].reverse().map((p) => pinOut(m, p)) }] : NOPE; }],
  ["PATCH", /^\/v1\/maps\/([0-9a-f-]{36})$/, ([id], body) => { if (!memberOf(id)) return NOPE; maps.get(id).title = body.title; return [204, undefined]; }],
  ["PUT", /^\/v1\/maps\/([0-9a-f-]{36})\/invite$/, ([id], body) => { const m = maps.get(id); if (!memberOf(id)?.owner) return NOPE; m.invite = body.enabled ? (m.invite ?? `e2eInvite${randomUUID().replace(/-/g, "")}`.slice(0, 24)) : null; return [200, { token: m.invite }]; }],
  ["POST", /^\/v1\/maps\/([0-9a-f-]{36})\/leave$/, ([id], body) => {
    const x = memberOf(id), m = maps.get(id); if (!x) return NOPE;
    const gone = body.memberId && body.memberId !== x.id ? (x.owner ? m.members.find((y) => y.id === body.memberId) : null) : x;
    if (!gone) return NOPE;
    drop(m, gone); return [204, undefined];
  }],
  ["POST", /^\/v1\/maps\/([0-9a-f-]{36})\/places$/, ([id], body) => {
    const m = maps.get(id); if (!memberOf(id) || body.placeIds.some((p) => !state.places.has(p))) return NOPE;
    let added = 0;
    for (const pid of body.placeIds) {
      const p = state.places.get(pid); if (m.places.some((x) => x.providerPlaceId === p.providerPlaceId)) continue;
      const from = [...state.analyses.values()].reverse().find((a) => a.source.url && a.candidates.some((c) => c.place?.id === pid));
      m.places.push({ ...publicPlace(p), id: randomUUID(), providerPlaceId: p.providerPlaceId, sourceUrl: from?.source.url ?? null, addedAt: new Date().toISOString(), addedBy: me.id, visitedAt: null, visitedBy: null }); added++;
    }
    return [200, { added }];
  }],
  ["PATCH", /^\/v1\/maps\/([0-9a-f-]{36})\/places\/([^/]+)$/, ([id, pid], body) => { const p = memberOf(id) && maps.get(id).places.find((x) => x.id === pid); if (!p) return NOPE; p.visitedAt = body.visited ? new Date().toISOString() : null; p.visitedBy = body.visited ? me.id : null; return [204, undefined]; }],
  ["DELETE", /^\/v1\/maps\/([0-9a-f-]{36})\/places\/([^/]+)$/, ([id, pid]) => { const m = memberOf(id) && maps.get(id); if (!m || !m.places.some((x) => x.id === pid)) return NOPE; m.places = m.places.filter((x) => x.id !== pid); return [204, undefined]; }],
];

function candidatesFor(text) {
  const names = Object.keys(MATCHES).filter((n) => text.includes(n));
  if (!names.length) names.push("Galata Tower");
  return names.map((n) => ({
    id: randomUUID(), name: n, category: MATCHES[n].category, city: "Istanbul", country: "Türkiye", confidenceLevel: "high", status: "pending",
    evidence: [{ type: "caption", description: `The caption names “${n}”.` }], matches: [MATCHES[n]], place: null,
  }));
}
function savePlace(m, collectionId) {
  let p = [...state.places.values()].find((x) => x.providerPlaceId === m.providerPlaceId);
  if (!p) { p = { id: randomUUID(), ...m, note: null }; state.places.set(p.id, p); }
  let cid = collectionId;
  if (!cid) {
    let c = [...state.collections.values()].find((x) => x.title === "Saved");
    if (!c) { c = { id: randomUUID(), title: "Saved", description: null, places: [] }; state.collections.set(c.id, c); }
    cid = c.id;
  }
  const c = state.collections.get(cid);
  if (c && !c.places.includes(p.id)) c.places.push(p.id);
  return p;
}
const publicPlace = (p) => ({ id: p.id, name: p.name, category: p.category, address: p.address, city: p.city, country: p.country, latitude: p.latitude, longitude: p.longitude });
const tripDetail = (t) => ({ ...t, days: t.days.map((d) => ({ id: d.id, number: d.number, date: d.date, places: d.items.map((i) => ({ ...publicPlace(state.places.get(i.placeId)), itemId: i.id, note: i.note, startTime: i.startTime ?? null, minutes: i.minutes ?? null })) })) });

const routes = [
  ...mapRoutes,
  ["GET", /^\/__ping$/, () => [200, { ok: true }]],
  // A trip dated today, for the Today card on Home: two stops today, one tomorrow.
  ["POST", /^\/__seed-today$/, (_m, body) => {
    const add = (m) => { let p = [...state.places.values()].find((x) => x.providerPlaceId === m.providerPlaceId); if (!p) { p = { id: randomUUID(), ...m, note: null }; state.places.set(p.id, p); } return p; };
    const next = (d) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
    const item = (p) => ({ id: randomUUID(), placeId: p.id, note: null });
    const t = { id: randomUUID(), title: "Bugünkü gezi", destination: "Istanbul", startsOn: body.date, endsOn: next(body.date), notes: null, days: [
      { id: randomUUID(), number: 1, date: body.date, items: [item(add(MATCHES["Galata Tower"])), item(add(HAGIA_SOPHIA))] },
      { id: randomUUID(), number: 2, date: next(body.date), items: [item(add(MATCHES["Karaköy Güllüoğlu"]))] },
    ] };
    state.trips.set(t.id, t); return [201, { id: t.id }];
  }],
  // Rain on every day, so the weekend suggestion has to be an indoor place.
  ["GET", /^\/v1\/weather$/, () => [200, { credit: "MET Norway", days: Array.from({ length: 10 }, (_, i) => ({ date: new Date(Date.now() + i * 86_400_000).toISOString().slice(0, 10), rainMm: 6.5, maxC: 9 })) }]],
  // The real API sends the audio to a speech model; the mock answers with a fixed transcript.
  ["POST", /^\/v1\/media\/transcribe$/, () => [200, { text: "We stopped for baklava at Karaköy Güllüoğlu on the way up.", language: "en" }]],
  ["POST", /^\/auth\/v1\/token$/, (_m, body) => [200, session(userOf(body.email ?? String(body.refresh_token ?? "").replace("refresh-", "") ?? FIRST))]],
  ["GET", /^\/auth\/v1\/user$/, () => (me ? [200, me] : [401, { message: "no session" }])],
  ["POST", /^\/auth\/v1\/logout$/, () => [204]],
  ["GET", /^\/v1\/home$/, () => [200, {
    placeCount: state.places.size,
    analyses: [...state.analyses.values()].reverse().map((a) => ({ id: a.id, status: a.status, url: a.source.url, platform: a.source.platform, title: a.source.title, image: a.source.image, placeCount: a.candidates.filter((c) => c.status === "confirmed").length, requestedAt: a.at })),
  }]],
  ["POST", /^\/v1\/shares$/, (_m, body) => {
    const text = [body.sourceUrl, body.sharedText].filter(Boolean).join(" ");
    const platform = /tiktok\.com/.test(body.sourceUrl ?? "") ? "tiktok" : body.sourceUrl ? "other" : "other";
    const a = { id: randomUUID(), at: new Date().toISOString(), status: "received", errorCode: null, text,
      source: { url: body.sourceUrl ?? null, text: body.sharedText ?? null, platform, title: body.sourceUrl ? "A video about Galata" : null, author: null, image: body.sourceUrl ? COVER_URL : null }, candidates: [] };
    state.analyses.set(a.id, a);
    return [201, { analysisId: a.id }];
  }],
  ["GET", /^\/v1\/analyses\/([^/]+)\/results$/, ([id]) => state.analyses.has(id) ? [200, state.analyses.get(id)] : [404, { message: "Not found" }]],
  ["POST", /^\/v1\/analyses\/([^/]+)\/run$/, ([id]) => {
    const a = state.analyses.get(id); if (!a) return [404, { message: "Not found" }];
    a.status = "completed"; a.candidates = candidatesFor(a.text); return [200, a];
  }],
  ["POST", /^\/v1\/candidates\/([^/]+)$/, ([id], body) => {
    for (const a of state.analyses.values()) for (const c of a.candidates) if (c.id === id) {
      if (body.decision === "save") { const p = savePlace(body.place, body.collectionId); c.status = "confirmed"; c.place = publicPlace(p); return [200, { placeId: p.id }]; }
      if (body.decision === "reject") c.status = "rejected"; else c.status = "pending";
      return [200, { ok: true }];
    }
    return [404, { message: "Not found" }];
  }],
  ["GET", /^\/v1\/places\/search$/, (_m, _b, url) => [200, { items: Object.values(MATCHES).filter((m) => m.name.toLowerCase().includes((url.searchParams.get("q") ?? "").split(",")[0].toLowerCase())) }]],
  // The import's look-up. The real one is tested in apps/api; here the name decides the answer.
  ["POST", /^\/v1\/places\/match$/, (_m, body) => {
    if (body.name.startsWith("Bilinmeyen")) return [200, { status: "none", place: null, options: [] }];
    const at = body.hint ?? { lat: 41.01, lon: 28.96 };
    const known = Object.values(MATCHES).find((m) => body.name.startsWith(m.name));
    const place = known ?? { provider: "osm", providerPlaceId: `import/${body.key}`, name: body.name, category: "cafe", address: "Örnek Sk. 1", city: at.lon > 100 ? "Kyoto" : "Istanbul", country: at.lon > 100 ? "Japan" : "Türkiye", latitude: at.lat, longitude: at.lon };
    if (body.name.startsWith("Şubeli")) return [200, { status: "check", place: null, options: [{ ...place, providerPlaceId: "branch/1", address: "Moda Cd. 12, Kadıköy" }, { ...place, providerPlaceId: "branch/2", address: "Ihlamurdere Cd. 40, Beşiktaş" }] }];
    return [200, { status: "sure", place, options: [] }];
  }],
  ["GET", /^\/v1\/places$/, () => [200, { items: [...state.places.values()].map(publicPlace) }]],
  ["GET", /^\/v1\/places\/([0-9a-f-]{36})$/, ([id]) => {
    const p = state.places.get(id); if (!p) return [404, { message: "Not found" }];
    const collections = [...state.collections.values()].filter((c) => c.places.includes(id)).map((c) => ({ id: c.id, title: c.title, note: null }));
    const sources = [{ id: "src-1", analysisId: "a-1", platform: "instagram", url: "https://www.instagram.com/p/e2e/", title: "Breakfast in Karaköy", author: "istanbul.eats", image: COVER_URL, sharedAt: new Date().toISOString(), evidence: p.name }];
    return [200, { ...publicPlace(p), note: p.note ?? null, website: null, collections, trips: [], sources }];
  }],
  ["PATCH", /^\/v1\/places\/([0-9a-f-]{36})$/, ([id], body) => {
    const p = state.places.get(id); if (!p) return [404, { message: "Not found" }];
    p.note = body.note || null; return [204, undefined];
  }],
  ["POST", /^\/v1\/places$/, (_m, body) => { const p = savePlace(body.place, body.collectionId); return [201, { placeId: p.id }]; }],
  ["GET", /^\/v1\/collections$/, () => [200, { items: [...state.collections.values()].map((c) => ({ id: c.id, title: c.title, description: c.description, placeCount: c.places.length })) }]],
  ["POST", /^\/v1\/collections$/, (_m, body) => { const c = { id: randomUUID(), title: body.title, description: body.description || null, places: [] }; state.collections.set(c.id, c); return [201, { id: c.id }]; }],
  ["GET", /^\/v1\/collections\/([^/]+)$/, ([id]) => {
    const c = state.collections.get(id); if (!c) return [404, { message: "Not found" }];
    return [200, { id: c.id, title: c.title, description: c.description, places: c.places.map((pid) => ({ ...publicPlace(state.places.get(pid)), note: null })) }];
  }],
  ["POST", /^\/v1\/collections\/([^/]+)\/places$/, ([id], body) => {
    const c = state.collections.get(id); if (!c) return [404, { message: "Not found" }];
    if (!c.places.includes(body.placeId)) c.places.push(body.placeId); return [204, undefined];
  }],
  ["PATCH", /^\/v1\/collections\/([^/]+)\/places\/([^/]+)$/, () => [204, undefined]],
  ["GET", /^\/v1\/(trips|collections)\/([^/]+)\/share$/, ([, id]) => [200, { token: state.shares.get(id) ?? null }]],
  ["PUT", /^\/v1\/(trips|collections)\/([^/]+)\/share$/, ([, id], body) => {
    if (body.enabled) state.shares.set(id, "e2eShareToken_" + id.slice(0, 12)); else state.shares.delete(id);
    return [200, { token: state.shares.get(id) ?? null }];
  }],
  ["GET", /^\/v1\/shared\/([^/]+)$/, ([token]) => {
    const id = [...state.shares.entries()].find(([, t]) => t === token)?.[0];
    const c = id && state.collections.get(id);
    if (!c) return [404, { message: "This link was turned off or doesn’t exist." }];
    return [200, { kind: "collection", title: c.title, description: c.description, places: c.places.map((pid) => ({ ...publicPlace(state.places.get(pid)), note: null })) }];
  }],
  ["GET", /^\/v1\/trips$/, () => [200, { items: [...state.trips.values()].map((t) => ({ id: t.id, title: t.title, destination: t.destination, startsOn: t.startsOn, endsOn: t.endsOn, placeCount: t.days.reduce((n, d) => n + d.items.length, 0) })) }]],
  ["POST", /^\/v1\/trips$/, (_m, body) => {
    const t = { id: randomUUID(), title: body.title, destination: body.destination ?? null, startsOn: body.startsOn ?? null, endsOn: body.endsOn ?? null, notes: body.notes ?? null, days: [{ id: randomUUID(), number: 1, date: body.startsOn ?? null, items: [] }] };
    state.trips.set(t.id, t); return [201, { id: t.id }];
  }],
  ["GET", /^\/v1\/trips\/([^/]+)$/, ([id]) => state.trips.has(id) ? [200, tripDetail(state.trips.get(id))] : [404, { message: "Not found" }]],
  ["POST", /^\/v1\/trips\/([^/]+)\/days$/, ([id]) => { const t = state.trips.get(id); t.days.push({ id: randomUUID(), number: t.days.length + 1, date: null, items: [] }); return [201, { ok: true }]; }],
  ["GET", /^\/v1\/trips\/([^/]+)\/ideas$/, () => [200, {
    destination: { name: "Istanbul", country: "Türkiye", kind: "city" }, cities: [],
    ideas: [
      { name: "Hagia Sophia", city: "Istanbul", category: "attraction", why: "Byzantine church, then mosque, with a huge dome.", match: HAGIA_SOPHIA },
      { name: "Galata Tower", city: "Istanbul", category: "viewpoint", why: "Views over the Golden Horn.", match: MATCHES["Galata Tower"] },
    ],
  }]],
  ["GET", /^\/v1\/trips\/([^/]+)\/travel-tips$/, () => [200, { legs: [], cities: [{ city: "Istanbul", tips: ["Get an Istanbulkart for trams, metro and ferries."] }] }]],
  ["PUT", /^\/v1\/trip-days\/([^/]+)\/order$/, ([id], body) => {
    for (const t of state.trips.values()) for (const d of t.days) if (d.id === id) { d.items.sort((a, b) => body.itemIds.indexOf(a.id) - body.itemIds.indexOf(b.id)); return [204, undefined]; }
    return [404, { message: "Not found" }];
  }],
  ["PATCH", /^\/v1\/trip-items\/([^/]+)\/plan$/, ([id], body) => {
    for (const t of state.trips.values()) for (const d of t.days) for (const i of d.items) if (i.id === id) {
      i.startTime = body.startTime; i.minutes = body.minutes;
      const to = body.dayId && t.days.find((x) => x.id === body.dayId);
      if (to && to !== d) { d.items.splice(d.items.indexOf(i), 1); to.items.push(i); }
      return [204, undefined];
    }
    return [404, { message: "Not found" }];
  }],
  ["POST", /^\/v1\/trip-days\/([^/]+)\/places$/, ([id], body) => {
    for (const t of state.trips.values()) for (const d of t.days) if (d.id === id) { d.items.push({ id: randomUUID(), placeId: body.placeId, note: null }); return [201, { ok: true }]; }
    return [404, { message: "Not found" }];
  }],
];

createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  if (url.pathname === "/e2e/cover.jpg") { res.writeHead(200, { "Content-Type": "image/jpeg" }); res.end(COVER); return; }
  const chunks = []; for await (const chunk of req) chunks.push(chunk);
  const bytes = Buffer.concat(chunks);
  const type = req.headers["content-type"] ?? "";
  let body = {};
  if (/json/.test(type) || !type) { try { body = bytes.length ? JSON.parse(bytes.toString("utf8")) : {}; } catch { /* form bodies */ } }
  else body = { contentType: type, bytes: bytes.length, seconds: req.headers["x-audio-seconds"] ?? null };
  const route = routes.find(([m, re]) => m === req.method && re.test(url.pathname));
  // Slow enough that closing the app lands in the middle of a long import.
  if (url.pathname === "/v1/places/match") await new Promise((r) => setTimeout(r, 80));
  // Set again after the wait: another request may have come in between.
  me = caller(req); state = stateOf(me?.email ?? FIRST);
  const [status, out] = route ? route[2](url.pathname.match(route[1]).slice(1), body, url) : [404, { message: "No mock for this route" }];
  appendFileSync(LOG, JSON.stringify({ method: req.method, path: url.pathname, status, auth: !!req.headers.authorization, user: me?.email ?? null, body, query: url.search }) + "\n");
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(out === undefined ? "" : JSON.stringify(out));
}).listen(8787, "127.0.0.1", () => console.log("mock listening on 8787"));
