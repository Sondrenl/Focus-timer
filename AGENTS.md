# Focus Timer (Pomodor) — Agent Guide

Focus Timer is a local-first Pomodoro timer and caffeine tracker PWA backed by a reactive Convex cloud backend (`@convex-dev/auth` Google OAuth) and served through a Cloudflare Worker edge router.

- **Domain invariants**: Read [`.agents/rules/domain-invariants.md`](.agents/rules/domain-invariants.md) for non-negotiable backend, frontend, edge, persistence, and testing guarantees.
- **Subsystem map**: Read [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) when you need ownership boundaries across frontend contexts, sync, Convex, and Cloudflare Workers.
- **Visual design system**: Read [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md) when designing or modifying UI components, tokens, layouts, or visual styles.

## Engineering Rules

These rules define **what must hold and why**. Keep them lean and prune any rule a future model follows unprompted.

1. **Replace Obstructing Patterns (Outcome Over Legacy)**: When an existing internal pattern blocks a cleaner fix, replace it to satisfy the product guarantee rather than layering compatibility adapters onto legacy mechanics.
2. **YAGNI & Minimal Surface Area**: Build only what the current requirement demands, and treat every added line — code, types, and tests — as permanent review and maintenance cost. Every added file, helper, UI detail, and test must trace directly to a stated requirement or domain invariant, because unrequested polish often forces whole upstream layers into existence. Keep diffs minimal and proportional to the task because speculative abstractions, redundant wrappers, and defensive over-building obscure intent and invite future regressions.
3. **Deletion & Simplification First**: Dead code, superseded paths, and legacy shims cause regressions and lure future work into complex workarounds. When fixing or replacing behavior, investigate whether obsolete code is the root cause and **delete it across the full vertical slice** (code, types, helpers, Convex functions/fields, storage keys, styles, and obsolete tests) rather than patching around it. When simplifying an over-built change, prefer removing whole redundant layers or stages over locally trimming inside them. Never keep commented-out code, speculative shims without a live external consumer, or test-only production escape hatches.
4. **Root-Cause Fixes Over Symptom Suppression**: Fix underlying defects rather than masking symptoms with broad `try/catch` swallowing, type escapes (`as any`, `@ts-ignore`), or weakened assertions. Catch only specific, expected failure modes with deliberate recovery.
5. **Keep Docs & Instructions in Sync**: Outdated instructions mislead future sessions and cause regressions. Whenever a change alters invariants, verification commands, deployment boundaries, or subsystem ownership referenced in `AGENTS.md`, `.agents/`, `docs/ARCHITECTURE.md`, or `README.md`, update or remove the affected references in the same change.

## Verification Gates

Run `npm run check` before claiming any change is complete. **It runs completely offline with zero cloud credentials** (Convex tests run in-memory via `convex-test`).

| Command | What It Verifies |
| :--- | :--- |
| `npm run check` | Full gate: all TypeScript projects, Biome lint, Knip dead-code check, Vitest suite, and Vite production build |
| `npm run typecheck` | Typechecks frontend/worker (`tsconfig.json`), Convex (`convex/tsconfig.json`), and tests (`tsconfig.test.json`) |
| `npm run lint` | Biome error-level static analysis (bugs, unused imports/variables, unreachable code, top-level hook rules; use `npm run lint:all` to also inspect hook-dependency and a11y warnings) |
| `npm run deadcode` | Knip check for unused files, exports, types, and dependencies (enforced in `npm run check` and CI) |
| `npm test` | Full Vitest + `convex-test` suite (use `npx vitest run tests/<file>.test.ts` for targeted runs) |
| `npm run build` | Production TypeScript + Vite/Rolldown bundle |
| `npm run format:check` | Opt-in Biome formatting check (`npm run format` to apply) |

Automated checks do **not** cover visual layout, mobile touch/swipe UX, real Web Audio, or live push delivery. On UI or browser-API changes, state clearly what was and was not verified in a browser.

Before claiming completion, confirm every new file, exported symbol, processing stage, and UI detail passes the necessity test — *what stated requirement or domain invariant breaks if it is deleted?* — cutting anything without a concrete answer, alongside passing `npm run check`. For high-risk changes (auth/tenancy, push/timer sync, guest/cloud hydration, Worker/CSP, or multi-file concurrency fixes), also run the `clean-room-audit` skill before claiming completion; skip it for low-risk edits.

## Ask First (Escalation Boundaries)

Pause and confirm with the user before:
- Making breaking or destructive Convex schema changes on live tables.
- Adding new dependencies or relaxing CSP, push-provider, or OAuth redirect allowlists.
- Performing any Cloudflare write action (Worker, DNS, or route changes — treat Cloudflare tools as read-only by default, and let GitHub Actions handle deploys).
- Pushing a branch to GitHub (any non-`main` push triggers live dev deploys).

## Git, Secrets & Deployment Boundaries

Deployment workflows trigger directly on git pushes (`.github/workflows/deploy-convex.yml`, `.github/workflows/deploy-dev-frontend.yml`) and run full verification before deploying; always run `npm run check` locally before pushing:

- **Never push directly to `main`**: Pushes to `main` automatically deploy to **production Convex** (`acrobatic-oyster-97`).
- **Non-`main` pushes auto-deploy to dev**: Pushing any feature/fix branch deploys to **dev Convex** (`agile-seahorse-756`) and the dev Cloudflare Worker (`focus-dev.namlos.studio`).
- **Never run manual production deploy commands or mutate production infrastructure**: Never modify `acrobatic-oyster-97`, the `focus-timer` Worker, or `focus.namlos.studio` via CLI or Cloudflare/MCP tools (read-only inspection of `focus-timer-dev` / `focus-dev.namlos.studio` is fine).
- **Never print, commit, or hardcode secrets** (`.env.local`, OAuth client secrets, VAPID private keys, or deploy tokens).
- Use topic branches (`feat/...`, `fix/...`, `perf/...`, `chore/...`) and Conventional Commits (`feat(scope):`, `fix(scope):`, `perf(scope):`, `refactor(scope):`, `test:`, `chore(scope):`).

<!-- convex-ai-start -->

This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read
`convex/_generated/ai/guidelines.md` first** for important guidelines on
how to correctly use Convex APIs and patterns. The file contains rules that
override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running
`npx convex ai-files install`.

<!-- convex-ai-end -->
