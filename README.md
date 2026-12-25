# Focus Timer (Pomodor)

A fast, modern Pomodoro timer and caffeine tracker PWA built with React 19, TypeScript, Tailwind CSS v4, Convex, and Cloudflare Workers. Engineered for frictionless flow state, zero-latency multi-device synchronization, and deep productivity insights.

[![Version](https://img.shields.io/badge/version-3.1.0-blue.svg)](package.json)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-purple.svg)](LICENSE)
[![Build & Tests](https://img.shields.io/badge/tests-passing-brightgreen.svg)](tests/)

---

## Features

- **Real-Time Multi-Device Sync**: Powered by reactive Convex WebSocket subscriptions. Active timers, coffee logs, custom tags, and preferences synchronize across mobile, tablet, and desktop without manual polling.
- **Drift-Free Background Timing**: Web Worker timing combined with wall-clock and server-scheduled completion ensures precision across backgrounded tabs, locked screens, and device sleep.
- **Multi-Device Web Push**: Background timer completion push notifications with strict push-provider allowlisting and rotating subscription tokens.
- **Tag-Scoped Caffeine Tracking**: Interactive coffee logging with optimistic updates, tag scoping, and daily intake analytics.
- **Productivity Analytics & Insights**: Multi-timeframe breakdowns (Day, Week, Month, Year, Custom, All-Time), activity calendars, tag distribution, and focus/caffeine insights.
- **Local-First with Cloud Continuity**: Full offline guest mode via local storage, with seamless Google OAuth sign-in (`@convex-dev/auth`) and instant cloud hydration.
- **PWA & Resilience**: Installable Progressive Web App with Screen Wake Lock support, synthesized Web Audio chimes, and self-healing stale-chunk recovery via Cloudflare Workers.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 8 (Rolldown), Tailwind CSS v4 (Material Design 3 tokens), Lucide React, Canvas Confetti
- **Backend & Auth**: [Convex](https://www.convex.dev/) (Reactive database, scheduled functions, HTTP actions, crons) + `@convex-dev/auth` (Google OAuth)
- **Edge Hosting**: Cloudflare Workers (`wrangler.json`, `worker/index.ts`, `public/_headers`)
- **Quality & Testing**: Vitest, `convex-test`, Biome, Knip

---

## Getting Started

### Prerequisites

- **Node.js** (v22 recommended)
- **npm** (v10 or newer)

### Installation

```bash
git clone https://github.com/Sondrenl/Focus-timer.git
cd Focus-timer
npm install
```

### Environment Configuration

Copy `.env.example` to `.env.local` for local frontend overrides:

```env
# Convex backend deployment URL (populated automatically by `npx convex dev`)
VITE_CONVEX_URL=https://your-deployment-name.convex.cloud

# Optional build-time environment override ('production' or 'preview')
# VITE_APP_ENV=preview
```

Configure Google OAuth (and optional Web Push) environment variables directly on your Convex deployment (not in Vite):

```bash
# Google OAuth (@convex-dev/auth)
npx convex env set AUTH_GOOGLE_CLIENT_ID your-google-client-id.apps.googleusercontent.com
npx convex env set AUTH_GOOGLE_CLIENT_SECRET your-google-client-secret
npx convex env set ALLOWED_REDIRECT_ORIGINS https://focus.namlos.studio,https://focus-dev.namlos.studio,http://localhost:5173

# Optional: Web Push notifications
npx convex env set SITE_URL https://focus-dev.namlos.studio
npx convex env set VAPID_PUBLIC_KEY your-vapid-public-key
npx convex env set VAPID_PRIVATE_KEY your-vapid-private-key
npx convex env set VAPID_SUBJECT mailto:you@example.com
```

### Development

Run both the Vite frontend and the Convex backend concurrently:

```bash
npm run dev
```

Or individually:
- `npm run dev:frontend` – Starts the Vite dev server (`http://localhost:5173`)
- `npm run dev:convex` – Starts the Convex dev sync process

### Verification, Testing & Build

```bash
# Run full verification gate (typecheck + lint + deadcode + test + build)
npm run check

# Individual checks
npm run typecheck     # Typecheck frontend/worker, Convex, and tests
npm run lint          # Biome error-level static analysis (`npm run lint:all` for warnings)
npm run deadcode      # Knip unused files, exports, types, and dependencies
npm test              # Full Vitest + convex-test suite
npm run build         # Typecheck app/worker and build production bundle
npm run format:check  # Check formatting with Biome (`npm run format` to apply)
```

---

## Keyboard Shortcuts

| Workspace | Key | Action |
| :--- | :--- | :--- |
| Timer | `Space` | Start / Pause timer |
| Timer | `←` | Previous interval |
| Timer | `→` | Skip to next interval |
| Timer | `R` | Reset current interval |
| Coffee | `+` / `=` | Log a cup of coffee |
| Coffee | `-` | Remove a cup of coffee |

*(Shortcuts are suppressed while typing in editable inputs, when modals/overlays are open, or during cloud hydration.)*

---

## Project Structure

```text
├── AGENTS.md               # Engineering principles, verification gates, and deployment boundaries
├── .agents/                # Scoped domain invariants and on-demand agent skills
├── docs/
│   ├── ARCHITECTURE.md     # Subsystem ownership map and deployment topology
│   └── DESIGN_SYSTEM.md    # Luminous Cotton M3 visual design language & app style guide
├── public/                 # Static assets, Web App Manifest, Service Worker, CSP/cache _headers
├── worker/
│   └── index.ts            # Cloudflare Worker asset/SPA routing & 404 stale-chunk handling
├── wrangler.json           # Cloudflare Workers prod & dev deployment config
├── convex/                 # Reactive real-time backend
│   ├── auth.ts             # @convex-dev/auth Google OAuth setup
│   ├── crons.ts            # Scheduled background maintenance tasks
│   ├── defaultData.ts      # Shared default settings/tags (imported by both frontend & Convex)
│   ├── http.ts             # HTTP routes (/push/rotate)
│   ├── schema.ts           # Database schema & compound indexes
│   ├── timer.ts            # Active timer state, server scheduling & cleanup
│   ├── sessions.ts         # Pomodoro session history & deduplication
│   ├── coffee.ts           # Tag-scoped caffeine tracking
│   ├── tags.ts             # Tag operations and color sanitization
│   ├── users.ts            # User profiles & settings persistence
│   ├── push.ts             # Web Push subscriptions & provider allowlist
│   ├── pushActions.ts      # RFC 8291 Web Push delivery actions
│   ├── telemetry.ts        # Passive run-level session attempt telemetry
│   └── migrations.ts       # Atomic backup import (export runs client-side)
├── src/
│   ├── components/         # UI components (Timer, Coffee, Stats, Tags, Settings, Profile)
│   ├── context/            # Layered state providers (Navigation, AuthProfile, Data, Timer)
│   ├── hooks/              # Reactive hooks & synchronization logic
│   ├── services/           # Convex client, repositories, audio, notifications, telemetry
│   ├── types/              # TypeScript definitions & data models
│   └── utils/              # Formatting, insights, stats, environment & chunk resilience
└── tests/                  # Automated Vitest & convex-test suite
```

---

## License

This project is licensed under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0-or-later).
