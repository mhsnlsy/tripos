# Roadmap

- [x] **Sprint 01: Foundation.** Monorepo, contracts, schema, API shell, web and mobile shells, design tokens. See README for what is verified and what is not.
- [ ] Sprint 02: Supabase project + auth (email, Google; Apple needs an Apple Developer account), share persistence and analysis job creation.
- [ ] Sprint 03: Android share intent, tested on a real device with Instagram, TikTok and YouTube payloads.
- [ ] Sprint 04: Analysis pipeline (metadata, text, then OCR/vision) behind provider adapters, with cost tracking.
- [ ] Sprint 05: Place resolution, results screen, confirm/reject/correct, collections.
- [ ] Sprint 06: Maps, trips and daily itinerary.
- [ ] Later: iOS Share Extension (needs an Apple Developer account and a device to test).

## Open decisions

- Places + map provider. Google Places permits long-term storage of place IDs only and requires a Google map when results are shown on a map; the current `places` table stores names, addresses and coordinates permanently. Choose the provider before Sprint 05.
- AI provider and monthly cost ceiling. Needed before Sprint 04.
