# Phase 00: Repository audit and baseline

## 1. Status

- Status: Completed
- Date: 2026-09-11 (audit); mapped to canonical plan 2026-09-13
- Owner: Engineering
- Reviewed by: Pending stakeholder review
- Commit or branch: Documentation on working tree

## 2. Objective

Understand the existing ENT Scribe / MediKiosk codebase before changing schema, auth, or clinical behavior.

## 3. Requirements Covered

- Architecture map, feature inventory, migrations, APIs, auth/RLS snapshot, debt, baseline tests

## 4. Current System Before This Phase

Monolith Next.js 14 app with ConsultationWizard as the primary clinical flow; Supabase Auth/Postgres/Storage.

## 5. Target Architecture

Inspect-only. Target later frozen in `FINAL_ARCHITECTURE.md`.

## 6. Implementation Summary

| File | Change | Reason |
|---|---|---|
| `docs/architecture/CURRENT_STATE.md` | Added | Baseline map |
| Other `docs/architecture/*.md` from early audits | Added | Data model, API, AI, security, scale |

No application code in this phase.

## 7. Technical Explanation

See `docs/architecture/CURRENT_STATE.md`. Dual `lib/` trees were later collapsed in Phase 1 folder work.

## 8. Security Review

Documented: unauthenticated APIs, service-role fallback, storage RLS breadth, extract-history empty-array on failure, open signup. Not remediated in Phase 0.

## 9. Database Changes

None.

## 10. API Contract

None changed.

## 11. Testing

Baseline at audit time: Jest suites passing; `tsc` passing; lint later configured.

## 12. Validation Results

```text
TypeScript: PASS (at original audit)
Lint: unconfigured at original audit; later PASS
Unit tests: PASS (71 at later checkpoints)
Integration tests: included in Jest
E2E tests: none
Security review: documented, not closed
Manual verification: N/A (docs)
```

## 13. Known Limitations

Audit can drift; live Supabase schema vs git not introspected.

## 14. Decisions and Alternatives

Inspect-first vs rewrite: inspect-first selected.

## 15. Next Phase

Phase 1 foundations (partially done) then security Phase 2. Architecture freeze 2026-09-13 is recorded in `phase-01` and `FINAL_ARCHITECTURE.md`.
