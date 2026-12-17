# TripOS

Your entire trip. One intelligent system.

## Layout

- `apps/api` Cloudflare Worker (Hono)
- `apps/web` Next.js
- `apps/mobile` Expo + Expo Router
- `packages/*` shared types, Zod validation, API client, design tokens, config
- `database/` migrations and database tests
- `docs/` PRD, architecture, API, database, roadmap

## Setup

Node 22 and pnpm 10.

```sh
pnpm install
pnpm lint && pnpm typecheck && pnpm test && pnpm build
pnpm dev
```

## Environment variables

See `.env.example` for the full list.

- API (server-side): `SUPABASE_URL`, `DATABASE_URL`, `WEB_BASE_URL` (CORS origin, defaults to `http://localhost:3000`). Locally, copy `apps/api/.dev.vars.example` to `apps/api/.dev.vars`.
- Web: `NEXT_PUBLIC_*`, see `apps/web/.env.example`. Public values, defaulting to the `tripos-dev` project.
- Mobile: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Same defaults.

## Status after Sprint 02 (2026-12-16)

Verified:

- lint, typecheck, unit tests, builds, OpenAPI validation
- migrations on local PostgreSQL 16 + PostGIS and on the hosted `tripos-dev` project, including cross-user RLS
- API integration tests against PostgreSQL: idempotent retries, concurrent retries, ownership
- end to end in headless Chrome with a local stand-in for Supabase Auth: sign in, save a link through the Worker into PostgreSQL, sign out

Not verified:

- sign-up, confirmation email and password reset against hosted Supabase Auth
- mobile app on a device or emulator (it compiles; sign-in has not been run)
- any deployment

Not built yet: Google/Apple sign-in, account deletion, native share, analysis, places, collections, map, trips.

## Share links

A trip or collection's owner can turn on a read-only link from its page (Share). The public address is `/s/<token>`, which the web app shows at `/shared?t=<token>` without an account; the native apps can claim the `/s/` path later. `functions/shared.ts` adds link-preview tags (`og:title`, `/og-share.png`). The database side is `database/migrations/0006_share_links.sql`.

## Manual test steps

1. `pnpm dev`, open the web app: create an account under Profile, then paste a link on Home and press "Save link".
2. `curl http://127.0.0.1:8787/v1/health` returns JSON with `status`.
3. `curl -X POST http://127.0.0.1:8787/v1/shares` returns a 401 JSON error.
4. In `apps/mobile`, `pnpm android` on a machine with the Android SDK: five tabs open.

## Deployment

Cloudflare Pages project `tripos`, connected to this repository; every push to `main` deploys. Configuration is in `wrangler.jsonc`: the static web export (`apps/web/out`) and the `/v1` API (`functions/`) are served from one origin. Build command: `pnpm --filter @tripos/web build`.

### Custom domain

`tripos.muhsinulusoy.dev` is attached to the Pages project (proxied CNAME to `tripos-3ia.pages.dev`). The `muhsinulusoy.dev` Worker custom domain has preview routing enabled, which claims `*.muhsinulusoy.dev`, so the zone also has a route `tripos.muhsinulusoy.dev/*` pointing at a small proxy Worker, `tripos-domain`, that forwards to the Pages project. If preview routing is turned off for the apex, that route and Worker can be deleted.
