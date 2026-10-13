# Phase 01: Turquoise media — implementation report

## 1. Status

- Status: **Partially complete — awaiting review**. App + mocked tests pass. **Live Storage/RLS denial proofs BLOCKED** (no isolated test project; production project was not used for attack tests).
- Date: 2026-10-13
- Scope: Phase 01 media only. Super Admin onboarding and green workflow redesign were not started.

## 2. Enforcement model

All clinical bytes go through **server endpoints + service role**. Browser clients do **not** call Storage.

| Actor | How they upload | How they read |
|---|---|---|
| Patient (intake token) | `POST /api/patient/media` after `resolveIntakeToken` | Cannot download via `/api/media`; queue token is not an auth secret |
| Doctor (clinic member, not super_admin) | `POST /api/patients/[id]/media` after `getAuthorizedClinicContext` + `verifyPatientAccess` | `GET /api/media/[id]` → 120s signed URL only after clinic+row check |
| Super Admin | Denied (`Forbidden: Platform administrators…`) | Denied same helper |
| Anonymous | 403 on doctor routes; invalid token 403 on intake | 403 |

Storage buckets `patient-media` and `consultation-media` are **private**. Unrestricted `authenticated` Storage policies were **dropped** and not replaced. `patient_media` public insert (`uploaded_by is null`) was **dropped**. Staging table has **RLS enabled and no policies** (anon/authenticated denied; service role only).

Client-supplied `clinicId`, `patientId`, and `storagePath` on patient upload are rejected.

## 3. Formats and limits

| Kind | Detected by | Max size |
|---|---|---|
| JPEG / PNG / WEBP | magic bytes | 10 MB |
| PDF | `%PDF` | 15 MB |
| MP4 / MOV / WEBM | `ftyp` / EBML | 50 MB |

Video duration: documented target ≤ 180s; **not enforced server-side** (no media-duration dependency). Browser MIME is never trusted alone; declared MIME must match sniffed type.

Paths: `{clinicId}/intake/{intakeLinkId}/{uuid}.ext` (staging) or `{clinicId}/{patientId}/{uuid}.ext` (doctor). Display names are sanitized.

## 4. Files changed (why)

| File | Why |
|---|---|
| `supabase/migrations/012_secure_clinical_media.sql` | Buckets private; drop unsafe policies; staging table; source/hash columns |
| `src/lib/media/*` | Validation, paths, storage rollback, pipeline |
| `src/app/api/patient/media/route.ts` | Token-only staging upload/delete |
| `src/app/api/patients/[id]/media/route.ts` | Doctor list + upload |
| `src/app/api/media/[id]/route.ts` | Authorized signed URL; no storage_path JSON leak; no Base64 |
| `src/lib/db/intake.ts` | Claim staging IDs after patient create (fields otherwise unchanged) |
| `PatientIntakeForm.tsx` | Upload-before-submit, progress/retry/video; same intake fields |
| `MediaUpload.tsx` / `MediaGallery.tsx` / `ClinicalMediaPanel.tsx` | Wired; camera only on Capture |
| Patient + consultation pages / workspace | View + upload without full-list refetch |
| Tests + `package.json` jest flags | Meaningful media/auth tests; Jest 30 `--testPathPatterns`; `--detectOpenHandles` instead of `--forceExit` |

## 5. Tests

| Suite | Label | Result |
|---|---|---|
| `tests/unit/media-validate.test.ts` | unit | Pass |
| `tests/integration/media-pipeline.test.ts` | mocked integration | Pass (incl. storage fail, db-fail cleanup, token reject, claim) |
| `tests/security/tenant_isolation.test.ts` | mocked route boundary | Pass (other clinic 404, super admin 403, unauth 403, forged patientId 400) |
| Full jest unit+integration+security | mixed | **13 suites / 108 tests pass** |
| Live Storage RLS | live Supabase | **BLOCKED** |

`npm run test:unit` now uses `--testPathPatterns` (Jest 30). Open-handle run with `--detectOpenHandles` completed in ~14s **without** `--forceExit` and **without** an open-handle warning on this pass. Cause of the earlier warning was not reproduced; do not treat that as a lifetime guarantee.

Oversized-file unit test exists. Browser E2E upload: not automated.

## 6. Commands

```
npx tsc --noEmit          PASS
npx next lint             PASS
npx jest --testPathPatterns=tests/unit --testPathPatterns=tests/integration --testPathPatterns=tests/security --detectOpenHandles
                          108 passed
npx next build            PASS
```

Forward-only migration `012_secure_clinical_media.sql` was applied to the configured database so staging/policies exist. No patient rows were deleted. No destructive Storage probes were run.

## 7. Remaining risks / manual steps

1. **Live RLS BLOCKED.** Manual: as Clinic B doctor, `GET /api/media/{clinicA-id}` must 403/404; as Super Admin same; unauthenticated same; Clinic A doctor 302/image.
2. Camera capture depends on browser/device; fallback is Choose files.
3. Video duration not measured on the server.
4. Unique hash index can collapse identical files in one clinic to one row (retry-safe; intentional).
5. Staging objects expire in metadata (`expires_at`); a sweeper job is not running yet — expired unclaimed objects may linger until a future cleanup job.

## 8. Next

Do **not** start Phase 02 (Super Admin onboarding) until this report is reviewed.
