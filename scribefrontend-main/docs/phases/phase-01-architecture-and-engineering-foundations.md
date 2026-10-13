# Phase 01: Architecture and engineering foundations

## 1. Status

- Status: Partially complete
- Date: 2026-09-13
- Owner: Engineering
- Reviewed by: Pending
- Commit or branch: Working tree

## 2. Objective

Establish maintainable boundaries: feature folders, documentation, data-access **decision**, engineering workflow. Do not break existing routes. Do not add Prisma.

## 3. Requirements Covered

- Feature-based layout (done)
- Direct Supabase + future repository boundary (decision done; repository **code** not done)
- Phase documentation structure (done this increment)
- Canonical architecture freeze (done this increment)
- Error-handling guide / CI as a formal gate: incomplete
- Shared validation module: incomplete

## 4. Current System Before This Phase

See `CURRENT_STATE.md`. Code lived in mixed `app/` + `lib/` with a large wizard.

## 5. Target Architecture

`docs/architecture/FINAL_ARCHITECTURE.md` — modular monolith, feature services, repositories, provider interfaces.

## 6. Implementation Summary

| File | Change | Reason |
|---|---|---|
| `src/features/*`, `src/app` groups | Earlier move | Feature layout |
| `docs/architecture/DATABASE_ARCHITECTURE_AUDIT.md` | Added | Prisma vs Supabase |
| `docs/architecture/decisions/ADR-001-*.md` | Added | Direct Supabase |
| `docs/architecture/FINAL_ARCHITECTURE.md` | Added | Freeze |
| `docs/architecture/VOICE_AND_STT_ARCHITECTURE.md` | Added | Voice freeze + inspect |
| `docs/architecture/decisions/ADR-002-*.md` | Added | Modular monolith |
| `docs/architecture/decisions/ADR-003-*.md` | Added | Batch STT v1 |
| `docs/phases/*` | Added | Phase workflow |
| `CLAUDE.md` | Updated | Project instructions |

**Not implemented:** `*.repository.ts` files, `src/lib/validation`, unified API error envelopes.

## 7. Technical Explanation

Dependency direction: `app` → `features` → `lib` → vendors. Wizard still violates this by calling Supabase and STT directly. Repositories are the next coding slice **after** auth restore is agreed (Phase 2) or in parallel only for read-only patient list if reviewers allow.

## 8. Security Review

Local `middleware.ts` still skips auth for UI preview. That is **out of scope to “complete” Phase 1** and is Phase 2 critical debt. Documented, not fixed in this increment.

## 9. Database Changes

None.

## 10. API Contract

None in this increment. Earlier aliases (`/api/voice/transcribe`, `/api/questionnaire/extract`, etc.) remain.

## 11. Testing

No new tests (docs + instructions). Existing Jest still the baseline.

## 12. Validation Results

```text
TypeScript: not re-run in this docs increment (no app code)
Lint: not re-run in this docs increment
Unit tests: not re-run in this docs increment
Integration tests: not re-run
E2E tests: none exist
Security review: PASS as documentation of debt; FAIL if claimed production-ready
Manual verification: docs only
```

## 13. Known Limitations

- Preview auth bypass
- No repository layer in code
- No empty `(patient)` / `conversation/` shells (intentional)

## 14. Decisions and Alternatives

- Prisma rejected (ADR-001)
- Modular monolith (ADR-002)
- Batch voice (ADR-003)
- Premature empty folders rejected

## 15. Next Phase

Stakeholder review of freeze docs. Recommended coding next: **Phase 4 recording boundary only** *or* **Phase 2 auth restore** first. Security-first: Phase 2 before storing more PHI. Product-demo-first: Phase 4 recorder split while keeping preview — **must not ship**. Default recommendation: **Phase 2** unless you explicitly prioritize the recorder refactor next.
