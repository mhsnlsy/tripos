# Database

Migrations are in `database/migrations`, applied in filename order.

- `0001_initial.sql`: the starter kit schema, unmodified.
- `0002_fix_media_ownership_and_timestamps.sql`: fixes two defects found by running 0001:
  1. `collections.cover_media_id` / `trips.cover_media_id` could reference another user's `media_assets` row (FK checks bypass RLS). Now a composite FK on `(cover_media_id, user_id)`.
  2. `timezone('utc', now())` assigned to `timestamptz` shifts values by the session offset (3 hours in Europe/Istanbul). Now plain `now()`.

- `0003_tighten_privileges.sql`: revokes `EXECUTE` on the signup trigger function and trims Supabase's default table grants.
- `0006_share_links.sql`: read-only share links for trips and collections. `share_links` holds one random 144-bit token per shared trip or collection; the owner turns it on or off with `set_share_link` (turning it off deletes the row, so the link stops working at once; turning it on again issues a new token). `get_shared(token)` is the only function `anon` can call: it returns public fields only (no ids, no owner, no trip notes). Covered in `database/tests/10_assertions.sql`, including another user and an anonymous visitor.

## Environments

- `tripos`: Supabase project `mmeiojixawycljfipney` (organization mhsnlsy), eu-west-2, free plan. Migrations 0001–0005 applied through the SQL editor on 2026-12-16; checked there: RLS on all 12 tables, signup trigger present, `get_home` executable by `authenticated` and not `anon`, `upsert_own_place` not exposed. It replaces the earlier project `kfohgadecdhhzwmikgwo`, which is no longer used.

## Testing

`pnpm test:db` creates a throwaway database on a local PostgreSQL 15+ with PostGIS, applies a minimal stub of Supabase's `auth` schema and all migrations, then runs `database/tests/10_assertions.sql`. `bash database/tests/run-api.sh` does the same and runs the API integration tests against the result.

## Rollback notes

- 0002 before commit of real data: reversible by restoring the two single-column FKs and old defaults. Its cleanup `UPDATE`s null out any cross-user cover references; that step is not reversible.
- 0001: rolling back means dropping the tables. **That destroys user data and is not a safe rollback.** On a disposable dev project, reset the project instead.
- Timestamps written before 0002 by a non-UTC session stay shifted; 0002 does not rewrite history.

## Share intake in production

The deployed API has no privileged database credential. It calls Supabase's Data API with the signed-in user's own token: reads are limited by RLS, and writes go through `public.create_share()` (migration 0004), a `SECURITY DEFINER` function that takes the user id from `auth.uid()`. Supabase's advisor flags this function as callable by signed-in users; that is intended.

This differs from the kit's "writes by trusted service role" plan. When the analysis worker arrives (Sprint 04) it will still need its own server-side credential for writing candidates and job status. When `DATABASE_URL` is set (local integration tests), the API uses a direct Postgres connection instead.
