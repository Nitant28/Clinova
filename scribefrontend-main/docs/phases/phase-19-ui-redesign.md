# Phase 19: Light blue-and-white UI redesign

## 1. Status

- Status: Completed (not pushed or deployed; awaiting review)
- Date: 2026-10-21
- Owner: Engineering
- Reviewed by: —
- Commit or branch: uncommitted working tree on `main`

## 2. Objective

Give every screen one consistent, light blue-and-white design. Remove the leftover dark screens and the fabricated numbers on admin pages.

## 3. Requirements Covered

- Every doctor, consultation, public, auth and admin screen uses the light theme.
- Shared tokens and components, so screens stay consistent.
- Admin pages show real data or say plainly that something is not configured. No placeholder metrics.

## 4. Current System Before This Phase

The doctor area mixed light and dark pages. The consultation wizard, workspace, patient intake, admin login and all clinical sub-components were dark.

Several admin pages showed hard-coded numbers:

- **System health:** uptime, latency and "Operational".
- **Usage:** made-up meters.
- **Clinic detail:** "1,248" consultations, "68% / 42%" usage, a placeholder phone and address.
- **Plans:** made-up clinic counts and prices.
- **Admin settings:** a fixed admin email and "Configured" badges regardless of the real state.
- **Invitation success:** a hard-coded expiry date.

## 5. Target Architecture

- **Design tokens:** defined in `tailwind.config.ts`, covering the `brand` scale, `canvas`, `ink`, `muted`, `line`, shadows and `bg-brand-gradient`.
- **Component classes:** defined in `src/app/globals.css`, including `.btn-*`, `.card*`, `.input`, `.badge-*`, `.table` and `.page`.
- **Clinical surfaces:** use the `ui` tokens in `src/components/ui/clinical-theme.ts`.
- **Server/view split:** each data page is a server `page.tsx` that loads data and passes plain props to a presentational `*View.tsx`. The dev-only design preview renders the same view with fictional fixtures.

## 6. Implementation Summary

| Area | Files | Change |
|---|---|---|
| Consultation | `features/encounters/components/ConsultationWizard.tsx`, `ConsultationWorkspace.tsx` | Light theme and a full-width stepper. The recording panel, sticky action bar, workspace header and view tabs are new. The report tab reuses `ClinicalReportDocument`. |
| Clinical components | TranscriptView, FollowUpPanel, MediaGallery, MediaUpload, VisitSummaryCard, HistoryReview, PrescriptionEditor, MedicationAutocomplete, DiagnosisSearch, DiagnosisPicker, DobField, LanguageSwitcher | Dark classes replaced with light tokens. |
| Auth | `components/auth/AuthShell.tsx`, login, admin login, forgot/reset password, activate, invite (`InviteViews.tsx`, `InviteForm.tsx`) | Shared split-screen layout. Login and form logic are unchanged. |
| Patient intake | `(public)/patient/start/[token]/IntakeFrame.tsx`, `PatientIntakeForm.tsx`, `page.tsx` | Mobile-first sections, a drop zone, symptom chips and a token success card. The consent text is unchanged. |
| Errors | `components/ui/StatusScreen.tsx`, `app/error.tsx`, `app/not-found.tsx`, `app/admin/error.tsx` | Shared status screen. |
| Admin | dashboard, clinics, clinic detail, new clinic, doctors, invitations, new invitation, health, audit logs, usage, plans, settings (each as a `*View.tsx` plus `page.tsx`) | Redesigned. Fake metrics replaced with real counts and live checks. |
| Admin data | `lib/admin/clinic-stats.ts`, `lib/plans/limits.ts` | Per-clinic counts, and client-safe plan limits that `quota.ts` re-exports. |
| Navigation | `components/layout/navigation.tsx` | "Plans & usage" split into Usage and Plans. |
| Preview | `dev-preview/registry.tsx`, `admin-previews.tsx`, `ClientPreviews.tsx` | Previews for consultation, auth, public and admin screens. |

## 7. Technical Explanation

- **System health:** runs a timed `clinics` head-count query and a `storage.listBuckets()` call. It then reports whether each environment variable is configured, showing only true or false and never the value.
- **Usage:** uses head-only counts over the last 30 days. The per-clinic table compares consultations this month (UTC) with `monthly_consultation_quota`.
- **Plans:** shows the `PLAN_LIMITS` tiers with real clinic counts per `plan_tier`. Features are not gated by tier in code, so every tier is described as including all clinical features.
- **New clinic:**
  - The form now sends `planTier`. `POST /api/admin/clinics` validates it against `PLAN_LIMITS` and sets the plan, consultation quota and storage quota.
  - If the database lacks the migration-007 columns, the clinic is created without them.
  - The form previously collected a plan, seat count and contact email that the API silently discarded. Those fields were removed.
- **New invitation:**
  - The form pre-selects `?clinicId=`, which the clinic page already linked to but the form ignored.
  - It shows the real `expires_at` from the API.
  - It drops the unused "doctor name" field.

## 8. Security Review

- Admin pages still call `requireSuperAdmin()` and read only counts, membership and operational audit columns. No patient-level rows are read.
- Environment checks expose only whether a value is set.
- **Design preview:**
  - It is served only when `NODE_ENV=development` and `DESIGN_PREVIEW=1`. Otherwise `notFound()`, and the middleware bypass is gated the same way.
  - Its fixtures are fictional.

## 9. Database Changes

None. The clinic-creation API can now write the existing migration-007 columns.

## 10. API Contract

`POST /api/admin/clinics` accepts an optional `planTier`: `starter`, `professional` or `enterprise`. An unknown value is ignored.

## 11. Testing

- Visual checks at 1440×900 for every doctor, consultation, public, auth and admin preview, and at 375×812 for patient intake.
- No test asserts on the markup that changed.

## 12. Validation Results

```text
TypeScript: pass (tsc --noEmit)
Lint: pass (no warnings)
Unit + integration: 31 suites, 324 tests passed
Build: pass (NEXT_DIST_DIR=.next-build)
E2E: not run (needs a running isolated app; selectors used by tests/e2e are preserved)
Manual verification: design preview screenshots
```

## 13. Known Limitations

- Authenticated pages were checked through the design preview, not against a live session, because local Supabase/Docker was unavailable.
- Billing is not connected, so Plans shows quotas only.

## 14. Decisions and Alternatives

- Fake admin numbers were removed rather than restyled. Misleading health or usage data in a clinical product is worse than an honest "not configured".
- The previous dark clinical theme was dropped in favour of a single light theme. No theme toggle was added.

## 15. Next Phase

Review, then push and deploy. Both still need the owner's approval.
