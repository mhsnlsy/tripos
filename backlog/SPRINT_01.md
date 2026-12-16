# Sprint 01 — Foundation

## Goal
Create a clean, buildable monorepo foundation with auth, database connectivity, shared contracts and a premium design system shell.

## Stories and acceptance criteria

### S01 — Monorepo
- pnpm workspace and Turborepo configured.
- Apps: mobile, web, api.
- Packages: shared-types, validation, api-client, design-system, config.
- Root scripts exist for dev, lint, typecheck and test.
- A fresh install succeeds from documented instructions.

### S02 — Mobile shell
- Expo app boots on Android emulator/device and iOS simulator where available.
- Expo Router navigation works.
- Screens: Home, Collections, Trips, Map, Profile.
- No inert buttons are presented as working features.

### S03 — Web shell
- Next.js app boots.
- Responsive application shell and matching navigation are implemented.
- Web has a URL paste entry point placeholder with a clear not-yet-connected state.

### S04 — API shell
- Cloudflare Worker starts locally.
- `/v1/health` returns a typed health response.
- Auth middleware verifies Supabase access tokens.
- Central error handler returns consistent JSON errors.
- Zod validates all request payloads.

### S05 — Database
- Initial migration applies to a development Supabase project.
- PostGIS is enabled.
- RLS is enabled on all user tables.
- Signup trigger creates profile and free subscription.
- Migration and rollback notes are documented. Do not claim rollback is safe if it drops user data.

### S06 — Shared contracts
- OpenAPI file is valid.
- Shared TypeScript DTOs align with OpenAPI.
- API client handles bearer tokens and standard errors.

### S07 — Design system
- Typography, spacing, radius, color and elevation tokens are defined.
- Light and dark themes exist.
- Button, text field, card, place row, empty state and loading state components exist.
- Visual language is premium editorial, not a generic dashboard.

## Definition of done
- TypeScript passes.
- Lint passes.
- Unit tests pass.
- Apps boot locally.
- Environment variable documentation is complete.
- No secrets are committed.
- Manual test steps are recorded.
