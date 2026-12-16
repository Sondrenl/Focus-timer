---
name: ship-pr
description: >-
  Use when finalizing a branch, self-reviewing a completed diff before push, or
  preparing/opening a pull request in Focus Timer. Do not use during mid-task
  iteration or exploratory changes.
---

# Ship PR

Ensure every PR is lean, verified, and safe to deploy before pushing or opening it.

## Pre-Flight Outcomes

1. **Branch safety**: Confirm you are on a topic branch (`feat/...`, `fix/...`, `perf/...`, `chore/...`) and **never** `main`. Remember that pushing a non-`main` branch automatically deploys to dev Convex (`agile-seahorse-756`) and `focus-dev.namlos.studio`, while merging to `main` deploys production Convex (`acrobatic-oyster-97`).
2. **Lean scope & dead-code audit**: Review `git diff` critically:
   - Remove any speculative features, unused options, or premature abstractions (YAGNI).
   - Delete obsolete or superseded code across the full vertical slice rather than keeping workarounds or dead exports.
   - Check `npm run deadcode` for newly introduced unused files, exports, types, or dependencies.
3. **Full verification passes**: Run `npm run check` and confirm zero errors.
4. **Domain invariants intact**: Verify any touched area still honors `.agents/rules/domain-invariants.md` (auth/ownership, input bounds, guest/cloud isolation, timer deduplication, Worker 404/CSP).
5. **Docs & instructions in sync**: If the change alters invariants, commands, deployment boundaries, or subsystem ownership, update or remove stale references in `AGENTS.md`, `.agents/`, `docs/ARCHITECTURE.md`, and `README.md` in the same PR.
6. **High-risk check (situational)**: If the PR touches auth/tenancy, timer scheduling/sync, guest/cloud hydration, Cloudflare Worker/CSP, or performs a multi-file refactor, consider running the `clean-room-audit` skill before merging.
7. **Commit & PR hygiene**: Use Conventional Commits and fill out `.github/pull_request_template.md` accurately with what changed, why, and what was verified.
