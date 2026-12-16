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
