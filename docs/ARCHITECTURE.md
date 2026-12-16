# TripOS Architecture

## Architectural style

Start with a modular monolith for the product API plus asynchronous workers. Do not split into microservices until measured scale or independent deployment needs justify it.

## Runtime components

- Mobile: Expo / React Native. Native share targets normalize incoming text, URLs and user-selected media references into a typed payload.
- Web: Next.js. Web shares use a paste-URL/upload fallback.
- API: Cloudflare Worker exposes `/v1` REST routes, verifies Supabase JWTs, applies rate limits and owns authorization.
- Queue: Cloudflare Queues decouples intake from content analysis.
- Worker consumers: URL resolver, metadata adapters, OCR/vision/transcription adapters, entity extraction and place resolution.
- Database: Supabase PostgreSQL + PostGIS. The service role is server-only. Client access, if any, remains constrained by RLS.
- Storage: private Cloudflare R2 bucket for explicitly user-supplied media and derived assets. Use short-lived signed URLs.

## Analysis workflow

1. Client sends normalized share payload and Idempotency-Key.
2. API validates ownership, URL scheme, input size and media references.
3. API stores source and analysis job in a transaction (or an outbox pattern if enqueue reliability requires it).
4. API enqueues job and returns 202 with analysisId.
5. Consumer resolves platform and permitted metadata access.
6. Consumer extracts text and visual evidence only from accessible or user-supplied content.
7. Entity extractor returns candidate places with evidence references.
8. Place adapter resolves candidates against a place provider.
9. Candidate confidence is computed from multiple signals, not copied from an LLM self-rating.
10. User reviews results. Only confirmed provider matches are added to the global places catalog and user collections.

## Reliability

- Idempotency key is unique per user and request intent.
- Queue processing is at-least-once; every consumer must be idempotent.
- Retry transient provider failures with bounded exponential backoff.
- Send exhausted jobs to a dead-letter queue.
- Store sanitized error codes separately from internal provider traces.
- Use polling initially; add realtime notifications only after UX requires them.

## Security boundaries

- All privileged database calls run server-side.
- Never embed service role, AI or Places API keys in mobile/web bundles.
- RLS is enabled on all user-scoped tables.
- Global place records are read-only to clients; only trusted backend code can write them.
- Validate every parent-child relationship server-side; never trust a client-supplied userId.
- Restrict URL schemes to HTTPS and block private IP ranges / localhost to prevent SSRF.
- Do not bypass platform login walls, DRM or access controls.
- Obtain explicit user selection before processing uploaded media.
- Apply retention limits to raw media and provide deletion workflows.

## Place identity

A `places` row is a provider-backed canonical place. A candidate is an unconfirmed extraction from one analysis. A candidate must not become a canonical place until provider resolution and user confirmation are complete.

Provider identifiers must be stored with the provider name. Avoid treating provider-specific fields as universal truth. Respect map provider caching, attribution and storage terms.

## Environments

Use separate Supabase projects, R2 buckets and Cloudflare environments for local/development, staging and production. Never test migrations against production first.
