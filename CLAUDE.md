# Claude Code Instructions — TripOS

Read these files before changing code:
- `docs/PRODUCT_SCOPE.md`
- `docs/ARCHITECTURE.md`
- `openapi/openapi.yaml`
- `database/migrations/0001_initial.sql`
- `backlog/SPRINT_01.md`

The user's decisions are fixed unless the user explicitly changes them:
- Product: TripOS
- Platforms: Android, iOS, web
- Capture: operating-system Share on mobile
- Analysis result: places list
- Design: calm, product-first interface. Geist type, neutral greys with one orange accent (#F0531C), ink buttons, list + map split views. Tokens live in packages/design-system; no serif display type, no uppercase eyebrows.
- Market: global, English-first

Work only on Sprint 01 unless explicitly instructed otherwise. Inspect the repository before editing. If an existing implementation conflicts with these docs, explain the conflict and propose a safe migration rather than deleting working code.

Do not scrape private social media pages, bypass authentication, defeat DRM or imply arbitrary URL video access is guaranteed. Build provider adapters and clear fallbacks. Never store an LLM guess as a verified place. Keep candidate evidence and user confirmation in the workflow.

Never expose service-role keys, database credentials or AI keys in client bundles. Enforce ownership on the server and preserve RLS.

After implementing, run tests, typecheck and lint. Report exact commands and results. Clearly distinguish tested functionality from scaffolding. Do not claim iOS Share Extension or Android Share Intent works without testing on the relevant platform.
