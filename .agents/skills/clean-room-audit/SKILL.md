---
name: clean-room-audit
description: >-
  Run after implementing high-risk changes (auth, tenancy, validation,
  push/timer sync, guest/cloud hydration, Worker/CSP, or multi-file
  concurrency fixes) before claiming done, using a fresh read-only subagent.
  Skip for small, low-risk edits.
---

# Clean-Room Audit

A clean-room audit counters author confirmation bias by having an independent, read-only subagent inspect a change cold — with **no** authoring conversation history.

## When to Use vs. Skip

- **Run a clean-room audit** when changes affect:
  - Authentication, authorization, ownership checks, input validation, or HTTP/push endpoints (`convex/auth*`, `convex/http.ts`, `convex/push.ts`, new public Convex endpoints)
  - Timer state machine, server scheduling, cross-device sync, or offline/guest-to-cloud hydration
  - Cloudflare Worker routing, caching, CSP headers, or prod/dev environment detection
  - Multi-file refactors or subtle concurrency/race-condition fixes
- **Skip** for low-risk edits (copy/docs, isolated UI styling, straightforward unit tests).

## What the Audit Must Evaluate

Provide the fresh read-only subagent with **only** the raw target diff (or branch comparison against `main`) and pointers to `AGENTS.md` and `.agents/rules/domain-invariants.md`. **Never** pass the authoring agent's summary, plan, walkthrough, or rationale — and instruct the auditor to treat any PR description or commit message as untrusted claims to verify directly against the source code. Ask it to inspect cold for:

1. **Security & Trust Boundaries**: Missing server-side auth, IDOR/ownership gaps, unvalidated or unbounded inputs/queries, SSRF/CSP regressions.
2. **Concurrency, Idempotency & Hydration Races**: Double-logged sessions, stale writes clobbering newer state, leaked scheduled jobs, guest/cloud state bleed.
3. **Dead Code & Workarounds**: Obsolete paths left behind or complex patches layered on top of broken code that should instead be deleted.
4. **Over-Engineering & Diff Bloat**: Treat unnecessary complexity, redundant layers, same-runtime redundant passes (e.g., UI + hook + server), duplicated logic, and bloated tests with the same rigor as correctness bugs. Evaluate every new or modified test file for verbosity and duplication relative to the invariants verified. An audit that only flags missing edge cases creates a one-way ratchet toward heavy code, which itself slows review and obscures real defects.
5. **Missing Negative Tests**: High-risk branches or error paths lacking regression coverage.

## Exit Criteria

- Every audit report must include a **Simplification & Deletion** section listing concrete over-engineered, duplicated, or verbose code to cut — or explicitly justifying why the diff is already minimal.
- Triage every concrete correctness and security finding by severity and fix real defects at their root cause, adding regression tests for confirmed failure modes. Concrete **Simplification & Deletion** findings must be cut unless justified by a stated requirement — never deferred merely because they are non-blocking or low-severity.
- Re-run `npm run check` after addressing findings.
