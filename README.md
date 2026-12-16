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

See `.env.example` for the full list. Sprint 01 reads only two, both server-side:

- `SUPABASE_URL`: needed for token verification (protected routes return 503 without it)
- `DATABASE_URL`: optional, used by `/v1/health`

Locally, copy `apps/api/.dev.vars.example` to `apps/api/.dev.vars`.

## Status after Sprint 01

Verified (2026-12-16):

- lint, typecheck, unit tests, OpenAPI validation
- web production build; all five routes return 200
- mobile Android JS bundle builds; shell renders in a browser via react-native-web
- Worker boots locally and `/v1/health` reaches PostgreSQL
- migrations and RLS assertions on local PostgreSQL 16 + PostGIS

Not verified:

- mobile app on an Android device/emulator or iOS simulator
- migrations on a hosted Supabase project
- token verification against a real Supabase project (tested with locally generated keys)
- any deployment

Not built yet: sign-in, share intake persistence, analysis, places, collections, map, trips.

## Manual test steps

1. `pnpm dev`, open the web app: five nav items work, "Find places" is disabled with a not-connected note.
2. `curl http://127.0.0.1:8787/v1/health` returns JSON with `status`.
3. `curl -X POST http://127.0.0.1:8787/v1/shares` returns a 401 JSON error.
4. In `apps/mobile`, `pnpm android` on a machine with the Android SDK: five tabs open.
