# API

The contract is `openapi/openapi.yaml`. TypeScript types are generated from it (`pnpm --filter @tripos/shared-types generate`); a test fails if they drift.

## Implemented

| Route | State |
|---|---|
| `GET /v1/health` | Public. Reports `database: ok / unreachable / not_configured`. |
| `POST /v1/shares` | Stores the source and a `received` analysis job in one transaction. Same key + same content returns the same job; same key + different content is `409`. Media shares return `501`. Nothing processes the job yet. |
| `GET /v1/analyses/{id}` | Status of the caller's own job; anyone else's is `404`. |
| Everything else in the contract | Not implemented. |

## Conventions

- Auth: Supabase access token as `Authorization: Bearer`. Verified against `<SUPABASE_URL>/auth/v1/.well-known/jwks.json` (ES256/RS256). The Supabase project must use asymmetric JWT signing keys.
- Errors: `{ "error": "<code>", "message": "...", "requestId": "..." }`.
- Share URLs must be HTTPS. Private-IP / DNS SSRF protection is still required when the URL resolver is built; Sprint 01 fetches no user URLs.
