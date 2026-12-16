# Roadmap

- [x] **Sprint 01: Foundation.** Monorepo, contracts, schema, API shell, web and mobile shells, design tokens. See README for what is verified and what is not.
- [x] **Sprint 02: Accounts and share persistence.** Supabase project, email auth on web and mobile, password reset on web, share intake and analysis job creation.
- [ ] Deployment: Worker to Cloudflare, web to a public URL, Supabase Auth site/redirect URLs set to that domain.
- [ ] Remaining auth: Google (needs an OAuth client), Apple (needs an Apple Developer account), account deletion.
- [ ] Sprint 03: Android share intent, tested on a real device with Instagram, TikTok and YouTube payloads.
- [ ] Sprint 04: Analysis pipeline (metadata, text, then OCR/vision) behind provider adapters, with cost tracking.
- [ ] Sprint 05: Place resolution, results screen, confirm/reject/correct, collections.
- [ ] Sprint 06: Maps, trips and daily itinerary.
- [ ] Later: iOS Share Extension (needs an Apple Developer account and a device to test).

## Open decisions

- Places + map provider. Google Places permits long-term storage of place IDs only and requires a Google map when results are shown on a map; the current `places` table stores names, addresses and coordinates permanently. Choose the provider before Sprint 05.
- AI provider and monthly cost ceiling. Needed before Sprint 04.

## Web MVP (December 2026)

Working on the web app: capture by link or text, place extraction with evidence and confidence, confirm / correct / reject, collections with notes, map, trips with daily plans, account deletion, installable PWA with a Share target.

Implementation notes that differ from the original plan:
- Analysis runs inside the Pages Function (`POST /v1/analyses/:id/run`) with Workers AI; there is no queue yet.
- Data access goes through `SECURITY DEFINER` functions called with the user's JWT (`database/migrations/0005_mvp.sql`); no service-role key is deployed.
- Places are matched against OpenStreetMap (Nominatim, Photon fallback) and stored per user. A place is saved only after the user confirms it.
- Public Nominatim/Photon and OpenFreeMap are suitable for low traffic only; replace before a public launch.

Not built: native Android/iOS share extensions, OCR / video / speech analysis, social login, cover image uploads. The PWA Share target has not been tested on a device.
