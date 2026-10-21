# Phase 18: Master integration & hardening

**Status: Partially complete** — code, tests, build and live AI verification done; live RLS/Storage, authenticated browser E2E and staging migration are BLOCKED on owner actions.

Detailed reports (repository root):
- `docs/deployment/VERCEL_DEPLOYMENT_READINESS.md` — verdict, env vars, migration 014, preview checklist
- `docs/testing/MEDIKIOSK_END_TO_END_TEST_REPORT.md` — commands, PASS/BLOCKED matrix, live evidence, performance
- `scribefrontend-main/docs/architecture/CLINICAL_AI_WORKFLOW.md` — audio → transcript → questions → signed record
- `scribefrontend-main/docs/clinical/README.md` — items awaiting clinical sign-off

## Requirements document items

| Requirement | Done |
| --- | --- |
| DOB instead of age (validated, age derived, not stored) | public intake, doctor new-patient form, wizard; all lists/charts show DOB-derived age |
| Throat anatomical region | schema, intake tags (5 languages), quick-pick diagnoses, ICD ranking |
| Remove presenting-complaints section from intake screen | wizard Patient step now has region only; symptoms come from the transcript |
| Fix extraction | root causes: 100 s model + missing option list; fixed and live-verified |
| Consultation photo/video uploads | visible upload panel in wizard (Recording→Diagnosis steps) and workspace; auto-upload with retry |
| Diagnosis dropdown | ICD-10-CM 2022 searchable combobox + validated quick-picks + working/confirmed |
| Medication dropdown + dose calculation | 246k-row catalogue search; governed dose engine (no rules shipped → manual dose) |
| Workflow UI | 7-step wizard with progress, consistent dark clinical theme tokens (`src/components/ui/clinical-theme.ts`) |
| Application error screen | `toLocaleDateString` + `timeStyle` crash on consultation detail page — fixed |

## Migrations

`supabase/migrations/014_clinical_workflow_hardening.sql` — not applied anywhere. Required by this code.

## Next step

Owner: make repo private → staging Supabase + 001–014 → push → Vercel Preview → run the preview checklist and `test:live-media`.
