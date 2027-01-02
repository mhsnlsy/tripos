# Maps and place search at scale

Checked on 2026-12-17. Prices and terms change; read the provider's page before switching.

## What runs today

| Part | Service | Limits that matter |
| --- | --- | --- |
| Map tiles (web, app WebView) | OpenFreeMap public instance (`tiles.openfreemap.org`) | No limit on map views or requests, no key. Free, funded by donations, may stop without notice. Offline downloads: at most 3,000 tiles / 50 MB each. |
| Place search | OSM Nominatim (`nominatim.openstreetmap.org`), Photon (`photon.komoot.io`) as fallback | Nominatim: at most **1 request per second for the whole app**, summed over all users; identify the app (User-Agent); cache results; no autocomplete; no bulk jobs; OSMF may switch an app off at any time. Photon: fair use. |

Policies: [Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/), [OpenFreeMap terms](https://openfreemap.org/tos/).

## What the API does (migration 0009)

- **Shared cache.** Every search answer is kept in `geocoder.cache` (30 days; empty answers 1 day). The same place
  shared by many people costs one provider call.
- **One queue for all users.** Before each call the API reserves a slot in `geocoder.providers`: Nominatim gets one
  call per 1.1 s, Photon one per 0.5 s, across every request in every data centre. A search that would wait more than
  6 s goes to the next provider instead.
- **Backing off.** A provider that answers 403 or 429 rests for 10 minutes for everyone.
- **Switchable without an app update.** Search runs on the server only. `NOMINATIM_URL` and `PHOTON_URL` (Cloudflare
  variables) point at another Nominatim- or Photon-compatible service; `off` turns one off.
- **Only the API can use it.** The functions check `GEOCODER_SECRET` (a Cloudflare secret) against a hash in
  `geocoder.settings`. Without it, search works as before: uncached, with a pause between calls.
- Search stays a button press, never search-as-you-type (Nominatim forbids autocomplete).

Rough capacity on the free setup: an analysis looks up about 3–12 places. With a cold cache the queue handles about
50 Nominatim + 120 Photon lookups a minute, so roughly 10–20 analyses a minute; cached places are instant.

## Importing Google Maps lists

The phone reads a Google Takeout export (`apps/mobile/lib/google-lists.ts`) and sends one place at a time to
`POST /v1/places/match` (`apps/api/src/services/match.ts`), so an import never holds more than one turn in the queue.

- The export has names and links, no coordinates (starred places may have them). The link's first number is an S2 cell:
  on about 580 public links with known coordinates it was within 200 m for 54%, 2.5 km for 75% and 9 km for 95%. It is
  used to search around and is never saved as the position.
- Saved without asking: the same name within 300 m of that hint, or the only landmark of exactly that name within 12 km.
  Anything else is shown to the person. What OpenStreetMap doesn't have can be kept without a position (provider `google`).
- We don't open the Google links or shared list pages to read coordinates: Google's terms don't allow bulk copying.

## When to move on, and where

| Option | Cost | Good for | Notes |
| --- | --- | --- | --- |
| Current (OSM public + cache) | Free | Up to a few hundred active users a day | Can be switched off by OSMF; no SLA. |
| Self-hosted Photon (planet index) | A server with ~4 cores, 16–32 GB RAM, ~200 GB disk; roughly €20–40/month (estimate) | Thousands of users, no per-request limit | Set `PHOTON_URL`, put it first. Needs updates every few weeks. |
| Geoapify | Free: 3,000 credits/day, 5 req/s, commercial use allowed with attribution. Paid from $59/month (10,000/day) | A paid safety net before self-hosting | Check caching terms before storing results. |
| LocationIQ (Nominatim-compatible) | Free: 5,000/day, 2 req/s, link-back required, cache only 48 h. Paid from $45/month | Drop-in for `NOMINATIM_URL` (needs a key parameter) | Short cache limit on the free plan. |
| Stadia Maps | Free plan is non-commercial only. From $20/month (1M credits) | Tiles + search from one vendor | |
| Google Places Text Search (Pro) | 5,000 free calls/month, then $32 per 1,000 | Best coverage of businesses | Terms restrict storing results and showing them on non-Google maps; not a fit for saved places. |

Map tiles: keep OpenFreeMap. If it ever stops, self-host the same tiles (OpenFreeMap is open source) or serve a
Protomaps PMTiles file from Cloudflare R2; only the style URL in `place-map.tsx` (web and app) changes.

Recommendation: stay free now. When place search is regularly refused or queued (see `geocoder.providers.calls` and
API logs for "busy"/"429"), run our own Photon first; take a paid API only if self-hosting isn't wanted.
