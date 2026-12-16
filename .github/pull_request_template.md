## Summary

<!-- What changed and why? Keep it concise. -->

## Verification

- [ ] `npm run check` passes (`typecheck`, `lint`, `test`, `build`)
- [ ] `npm run deadcode` reviewed (no new unused files, exports, types, or dependencies)
- [ ] Added or updated regression/security tests for changed behavior

## Lean & Invariants Checklist

- [ ] **YAGNI / Lean scope**: Changes stay scoped to the requirement with no speculative abstractions or extras
- [ ] **Deletion first**: Removed obsolete/dead code across the vertical slice instead of working around it
- [ ] **Docs & instructions in sync**: Updated or removed stale references in `AGENTS.md`, `.agents/`, `docs/ARCHITECTURE.md`, or `README.md` if invariants, commands, or architecture changed
- [ ] **Backend invariants** *(if `convex/` touched)*: Server-derived auth/ownership, validated & bounded inputs/queries, Convex AI guidelines followed
- [ ] **Frontend & sync invariants** *(if `src/` touched)*: Guest/cloud isolation preserved, timer responsiveness & M3 tokens intact
- [ ] **Edge / CSP invariants** *(if `worker/`, `public/_headers`, or `wrangler.json` touched)*: `/assets/*` 404 behavior, strict CSP, and prod/dev isolation intact
- [ ] **Clean-room audit** *(optional — recommended for auth, timer/sync, hydration, Worker/CSP, or large refactors)*
