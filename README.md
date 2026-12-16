# TripOS Starter Kit

This is the initial implementation package for TripOS. It contains product scope, technical architecture, a Supabase/PostgreSQL schema migration, OpenAPI contracts, environment variable names, Sprint 01 acceptance criteria and Claude Code instructions.

## Important

This package is a specification and backend contract starter, not a complete runnable application. It does not contain platform signing credentials, production secrets, paid provider credentials or a tested iOS/Android share extension.

## Contents

- `CLAUDE.md` — instructions for the coding agent
- `docs/PRODUCT_SCOPE.md` — MVP scope and locked product decisions
- `docs/ARCHITECTURE.md` — system boundaries and processing flow
- `database/migrations/0001_initial.sql` — initial Supabase schema and RLS policies
- `openapi/openapi.yaml` — versioned REST API contract
- `.env.example` — required environment variable names
- `backlog/SPRINT_01.md` — first sprint tasks and acceptance criteria

## Suggested order

1. Create separate development Supabase and Cloudflare environments.
2. Review and apply the SQL migration to the development database only.
3. Validate the OpenAPI document.
4. Give the repository and this package to Claude Code.
5. Implement Sprint 01 and run tests before starting native share integration.

## Configuration notes

- Never commit real values from `.env`.
- Keep Supabase service role and AI/Places API credentials in Worker secrets only.
- The R2 bucket must be private by default.
- Confirm the installed PostGIS extension schema in the target Supabase project before applying the migration.
- The migration enables `pg_trgm` before creating the trigram index. Confirm that your Supabase project permits extensions in the `extensions` schema.
