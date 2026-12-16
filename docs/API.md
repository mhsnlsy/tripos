# API

The contract is `openapi/openapi.yaml`. TypeScript types are generated from it (`pnpm --filter @tripos/shared-types generate`); a test fails if they drift.

## Implemented in Sprint 01

| Route | State |
|---|---|
| `GET /v1/health` | Implemented. Public. Reports `database: ok / unreachable / not_configured`. |
| `POST /v1/shares` | Auth, `Idempotency-Key` check and payload validation implemented. Returns `501 not_implemented`: nothing is stored or queued yet. |
| Everything else in the contract | Not implemented. |

## Conventions

- Auth: Supabase access token as `Authorization: Bearer`. Verified against `<SUPABASE_URL>/auth/v1/.well-known/jwks.json` (ES256/RS256). The Supabase project must use asymmetric JWT signing keys.
- Errors: `{ "error": "<code>", "message": "...", "requestId": "..." }`.
- Share URLs must be HTTPS. Private-IP / DNS SSRF protection is still required when the URL resolver is built; Sprint 01 fetches no user URLs.
