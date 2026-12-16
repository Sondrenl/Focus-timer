# Focus Timer — Architecture & Subsystem Boundaries

This document maps **what each subsystem owns and why it exists** so contributors and agents can navigate ownership boundaries without relying on volatile internal symbol names.

## System Topology

```mermaid
flowchart LR
    subgraph Browser["Browser / PWA (React 19 + Vite 8)"]
        UI["UI Views & M3 Tokens"]
        Ctx["Context Layers (Navigation -> AuthProfile -> Data -> Timer)"]
        Local["Guest LocalStorage & Cloud Snapshot Cache"]
        Worker["Timer Web Worker & Service Worker"]
    end

    subgraph Edge["Cloudflare Worker (worker/index.ts)"]
        Assets["Hashed /assets/* (404 on miss, immutable cache)"]
        SPA["SPA index.html Fallback & Security Headers"]
    end

    subgraph Cloud["Convex Backend (convex/)"]
        Auth["@convex-dev/auth (Google OAuth)"]
        DB["User, Timer, Session, Coffee, Push & Telemetry Tables"]
        Sched["Scheduled Timer Completion & Stale Cleanup Cron"]
        Push["Web Push Dispatch & /push/rotate HTTP Action"]
    end

    UI <--> Ctx
    Ctx <--> Local
    Ctx <--> Worker
    Browser <--> Edge
    Ctx <--> Auth
    Ctx <--> DB
    DB <--> Sched
    Sched --> Push
    Worker -.->|Subscription rotation| Push
```

## Subsystem Ownership

### 1. Frontend State & View Shell (`src/App.tsx`, `src/context/`)
- **Layered Contexts**: Navigation, auth/profile, domain data, and active timer state are separated into stacked providers so top-level view switches do not trigger unnecessary auth subscriptions or re-renders.
- **Persistent Timer Workspace**: The timer workspace remains mounted across view changes so countdown ticks and animations stay live, while secondary views (coffee, tags, stats, settings, profile) load lazily with idle and hover prefetching gated by `Save-Data`.
- **Design Tokens**: Material Design 3 Cotton palette tokens, typography, radii, and elevations live centrally in `src/index.css` via Tailwind CSS v4 `@theme`.

### 2. Dual Local-First & Cloud Sync (`src/services/storage/`, `src/services/sync/`, `src/hooks/data/`)
- **Why**: Focus Timer must work immediately offline as a guest and transition seamlessly to cloud sync when signed in, with zero guest-to-cloud state bleed.
- **Ownership**:
  - Guest repositories own offline guest persistence in browser storage.
  - The cloud snapshot cache stores a user-scoped snapshot so returning authenticated users hydrate without flashing guest defaults.
  - Local ownership tracking records whether browser storage belongs to a guest or a specific cloud account, gating migration on sign-in.
  - Optimistic updates and today-scoped coffee queries keep caffeine logging responsive without waiting for full history queries.

### 3. Timer Engine & Server Scheduling (`src/context/timer/`, `convex/timer.ts`, `convex/crons.ts`)
- **Why**: Browser background throttling and mobile screen locks cause interval drift; multiple open devices can otherwise race on completion or auto-start loops.
- **Ownership**:
  - Running intervals anchor to wall-clock/server end timestamps rather than tick accumulation.
  - Convex schedules a server-side completion job per active run, deduplicates session writes per run, cancels stale scheduled jobs on state changes, and caps unattended server auto-starts.
  - A periodic cron job cleans up abandoned stale timers.

### 4. Multi-Device Web Push & Subscription Rotation (`convex/push.ts`, `convex/pushActions.ts`, `convex/http.ts`, `src/services/notification/`)
- **Why**: Backgrounded devices need completion notifications without opening SSRF vectors or requiring interactive auth during Service Worker subscription rotation.
- **Ownership**:
  - Push endpoints are validated against an HTTPS push-provider allowlist and capped per user.
  - `/push/rotate` authenticates Service Worker key rotations via SHA-256 hashed rotation tokens with bounded request body sizes and CORS origin allowlisting.

### 5. Passive Session Telemetry (`convex/telemetry.ts`, `src/services/telemetry/`)
- **Why**: Captures run-level focus attempt metadata for analytics while remaining resilient to out-of-order client/server updates.
- **Ownership**: Upserts validate bounds server-side and merge monotonically so stale or less-detailed writes never overwrite terminal or richer attempts.

### 6. Edge Routing, Security Headers & Environments (`worker/index.ts`, `wrangler.json`, `public/_headers`, `src/utils/environment.ts`, `src/services/convex/`)
- **Why**: Stale PWA clients requesting old hashed JS chunks after a deploy must receive HTTP 404 (triggering chunk recovery) instead of `index.html`, and production/dev backends must never cross-contaminate.
- **Ownership**:
  - `worker/index.ts` serves `/assets/*` strictly from static assets with HTTP 404 (`no-store`) on misses, and serves SPA `index.html` fallback for non-asset `GET`/`HEAD` routes.
  - `public/_headers` enforces strict CSP, `X-Frame-Options: DENY`, HSTS, immutable `/assets/*` caching, and `no-store` on `/sw.js`.
  - Environment detection routes production (`focus.namlos.studio`) to prod Convex (`acrobatic-oyster-97`) and dev/preview/local (`focus-dev.namlos.studio`, `localhost`) to dev Convex (`agile-seahorse-756`).

## Deployment Topology

| Trigger | Convex Target | Frontend Target | Workflow |
| :--- | :--- | :--- | :--- |
| Pull Request | None (verify only) | None (verify only) | `.github/workflows/ci.yml` |
| Push to non-`main` branch | Dev (`agile-seahorse-756`) | Dev Worker (`focus-dev.namlos.studio`) | `deploy-convex.yml`, `deploy-dev-frontend.yml` |
| Push to `main` | **Production** (`acrobatic-oyster-97`) | Production (`focus.namlos.studio`, via Cloudflare) | `deploy-convex.yml` |
