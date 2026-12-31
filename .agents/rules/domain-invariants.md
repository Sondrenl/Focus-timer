# Focus Timer — Domain Invariants

These invariants describe **what must remain true and why** across Focus Timer's subsystems.

## Backend (`convex/`)

- **Generated Code & Repo Overrides**: Never hand-edit `convex/_generated/`. Where this repo intentionally diverges from `convex/_generated/ai/guidelines.md`, follow the repo conventions:
  - Auth uses `@convex-dev/auth` (`getAuthUserId` via `convex/authHelper.ts` and `ConvexAuthProvider` on the client), not raw `ctx.auth.getUserIdentity()`.
  - Backend tests belong in `tests/` (never `convex/`, which Vitest and `tsconfig.test.json` do not discover).
  - Push and auth helpers currently read `SITE_URL` and `VAPID_*` from `process.env` rather than generated `env`.
- **Dual-Runtime Shared Data (`convex/defaultData.ts`)**: Imported directly by both the browser bundle (`tsconfig.app.json`) and Convex; keep it pure runtime-agnostic TypeScript with no Convex server APIs or `process.env`.
- **Server-Authoritative Identity & Tenancy**: Always derive the caller server-side from the authenticated session — never trust client-supplied user IDs. Validate table IDs (`ctx.db.normalizeId`) and verify record ownership (`doc.userId === user._id`) before reading, mutating, or deleting user-owned records to prevent IDOR and cross-table deletion.
- **Validated & Bounded Operations**: Every public query, mutation, and HTTP route must validate argument shapes and enforce domain bounds (tag name length and hex color sanitization, session duration and future-timestamp limits, daily coffee cup cap, bounded indexed reads rather than unbounded full-table scans).
- **Schema & Persisted-State Backward Compatibility**: Live Convex tables, browser `localStorage` snapshots, and exported JSON backups hold real user data. Schema or storage changes must remain backward-compatible with existing persisted records or include an explicit migration path, and hydration/import paths must tolerate older or malformed shapes defensively.
- **Authoritative Timer, Idempotency & Deduplication**: Running timers anchor to server/wall-clock timestamps with deduplicated run IDs and bounded unattended server auto-starts. Changing or stopping a timer must cancel stale scheduled completion jobs so intervals never double-log, race across devices, or loop infinitely.
- **Push Security**: Web Push endpoints must be restricted to HTTPS URLs from an authorized push provider allowlist to prevent SSRF, and `/push/rotate` must authenticate via hashed rotation tokens with bounded request body sizes.
- **Monotonic Telemetry**: Passive session-attempt telemetry merges must preserve terminal/richer states so delayed or stale updates never overwrite completed or more detailed runs.

## Frontend (`src/`)

- **Single Source of Truth & Guest/Cloud Isolation**: Every state slice should have one authoritative owner across React memory, `localStorage`, the cloud snapshot cache, the timer Web Worker, and Convex. Guest `localStorage` state and authenticated cloud state must never leak into one another during hydration, sign-in migration, or sign-out.
- **Instant Startup, Performance & Resilience**: Keep the active timer mounted and responsive across view transitions without top-level auth-waterfall subscriptions or Suspense flashes on preloaded secondary views. Keep heavy dependencies and secondary views off the initial critical path, respect `Save-Data` on background prefetching, and ensure core timer use degrades gracefully offline or when optional browser APIs (Wake Lock, Notifications, Web Audio, storage) are unavailable. Secondary-view failures must never break the active timer.
- **Single-Pass, Single-Owner Enforcement**: Each validation, deduplication, or capping rule should execute once per execution path, owned by the layer that commits the state (server for cloud writes; local merge boundary for guest writes), because duplicated logic drifts over time and inflates changes. Do not introduce intermediate sanitizers or unrequested pre-flight UI previews that force re-implementing commit-time rules upstream.
- **Design System & Input Safety**: Surfaces, typography, and elevation should align with the Material Design 3 token system in `src/index.css` and `docs/DESIGN_SYSTEM.md`. Touch gestures (such as drawer swipes) must not interfere with form controls, and keyboard shortcuts must remain suppressed inside editable controls, open overlays/modals, and while cloud state is hydrating.

## Edge Worker, Service Worker & Environments (`worker/`, `public/`, `wrangler.json`)

- **Stale-Chunk Resilience**: Missing `/assets/*` requests must return HTTP 404 (`Cache-Control: no-store`, `X-Content-Type-Options: nosniff`) — never the SPA `index.html` fallback — so stale PWA clients can detect missing hashed chunks and recover instead of executing HTML as JavaScript.
- **Untyped Service Worker Contract (`public/sw.js`)**: `public/sw.js` is plain JS (unchecked by TypeScript or Vite) and shares an IndexedDB metadata schema with `src/services/notification/pushRotationStore.ts` and the `/push/rotate` JSON payload contract with `convex/http.ts`. Keep all three aligned on any push-rotation schema or payload change.
- **Strict Security & Cache Headers**: Preserve strict CSP, `X-Frame-Options: DENY`, HSTS, immutable `/assets/*` caching, and `no-store` on `/sw.js` in `public/_headers`.
- **Prod vs. Dev Isolation**: Keep production (`focus.namlos.studio` -> `acrobatic-oyster-97`) strictly isolated from dev/preview/local (`focus-dev.namlos.studio` / `localhost` -> `agile-seahorse-756`).

## Testing (`tests/`)

- **Real Behavior & Failure Modes**: Prefer pure-logic and integration tests that exercise real behavior over fragile mocks. Changes to auth, ownership, validation, timer transitions, or edge routing should include negative/failure-case tests.
- **High-Signal Tests**: Keep tests as lean and non-repetitive as production code — verbose, boilerplate-heavy test suites obscure which invariant is being verified and raise review and maintenance cost without adding confidence.
- **No Test-Only Production Hacks**: Never add test-only exports or production runtime guards solely to make tests pass.
- **Runtime Boundary**: Vitest defaults to `node`, while `convex-test` backend suites require `// @vitest-environment edge-runtime` at the top of the file.
