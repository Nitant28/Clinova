# Phase 01: Turquoise media — inspection and baseline (no implementation)

## 1. Status

- Status: **Blocked pending review** — inspection and baseline only. No media code was changed in this pass.
- Date: 2026-10-13
- Owner: Cursor agent
- Reviewed by: pending
- Commit or branch: working tree (audit only)

## 2. Objective

Map existing patient/doctor media behaviour against Phase 1 turquoise requirements, record baseline test/build results, and stop for review before any implementation.

## 3. Requirements Covered (audit vs turquoise)

| Requirement | Existing? | Gap |
|---|---|---|
| Patient intake attach prescriptions, photos, videos | Partial | Images + PDF only; no video; no document-type picker |
| Server validates intake token, type, size, permissions | Partial | Token resolved server-side; MIME is client `file.type`; no magic-byte check; 10 MB; no video; no rate limit |
| Private Storage + Postgres metadata | Partial | Code targets bucket `patient-media`; metadata table `patient_media` exists; leftover Base64 path still served |
| Random object IDs; clinic/patient from server records | Partial | UUID in path; clinic from token; `patientId` still taken from client then checked against token clinic |
| Queue token after intake | Present | Intake API + form show queue token (green; do not redesign) |
| Doctor sees attachments in clinic queue / patient chart | Partial | Patient chart lists file names only; no open/preview/download; no doctor upload on that page |
| Doctor camera + file select, progress, retry, failure | Partial / unused | `MediaUpload.tsx` exists but is **not imported** by any page |
| Dedicated media section with time and document type | Partial | Names + mime on chart; type/time not shown; `/media` lists clinic files |
| Consultation-linked media | Schema exists | `patient_media.consultation_id` unused by doctor UI; separate `consultation_media` used only by unused component |
| Never public URLs | Partial | Signed URL (300s) after clinic auth; Storage RLS on `consultation-media` is any authenticated user; no `patient-media` Storage policies in migrations |
| Super Admin cannot read clinical media | Partial in app | `getAuthorizedClinicContext` rejects `platform_role === 'super_admin'`; Storage RLS does not encode that |
| Cleanup if Storage succeeds and DB insert fails | Missing | Object left in bucket |
| Resumable / multipart video | Missing | Not implemented |
| 14 Phase 1 media tests | Missing | No media upload tests; tenant RLS file is placeholders |

## 4. Current System Before This Phase

### Implementation map (actual paths)

**Clients**

- `src/lib/db/supabase/client.ts` — browser client
- `src/lib/db/supabase/server.ts` — cookie SSR; preview client if public env unset
- `src/lib/db/supabase/service.ts` — service-role client (required for intake Storage upload)

**Patient intake**

- `src/app/(public)/patient/start/[token]/page.tsx` — token page
- `src/app/(public)/patient/start/[token]/PatientIntakeForm.tsx` — demographics, history, meds, allergies, photos/PDFs, consent, queue token
- `src/lib/db/intake.ts` — token resolve + queue token
- `src/app/api/patient/intake/route.ts` — create patient
- `src/app/api/patient/media/route.ts` — POST files after patient exists

**Doctor viewing / listing**

- `src/app/(doctor)/patients/[id]/page.tsx` — lists `patient_media` names; **no preview, no upload**
- `src/app/(doctor)/consultations/new/page.tsx` — passes intake media into wizard
- `src/features/encounters/components/ConsultationWizard.tsx` — `PatientPhotos`
- `src/features/documents/components/PatientPhotos.tsx` — `<img src="/api/media/{id}">`
- `src/app/(doctor)/media/page.tsx` — clinic media list
- `src/app/api/media/[id]/route.ts` — authorized fetch; Base64 fallback or signed URL
- `src/app/api/patients/[id]/media/route.ts` — GET list only

**Doctor upload (written, not wired)**

- `src/features/documents/components/MediaUpload.tsx` — browser uploads to `consultation-media` with `capture="environment"` always on
- `src/features/documents/components/MediaGallery.tsx` — expects precomputed `signedUrl`; unused

**Auth**

- `src/lib/security/auth.ts` — clinic membership; Super Admin blocked from clinical context
- `src/middleware.ts` — session gate

**Schema / RLS**

- `supabase/migrations/001_initial_schema.sql` — `consultation_media`; Storage policies for `consultation-media` (**any authenticated**)
- `supabase/migrations/004_patient_intake_and_multitenancy.sql` — `patient_media`; clinic-member select/insert; **public insert if `uploaded_by is null`**
- `supabase/migrations/006_strict_tenant_consistency.sql` — `patient_media.clinic_id` must match patient
- No migration creates `patient-media` bucket or Storage RLS for it (README claims both buckets)

**Tests**

- `tests/unit/**` — STT, notes, schemas, validation (not media)
- `tests/integration/**` — mocked AI route smoke tests (not Storage)
- `tests/security/tenant_isolation.test.ts` — **placeholder `expect(true)`**; not real RLS

### Existing behaviour (confirmed)

1. Patient can select images/PDFs on intake; after patient create, POST `/api/patient/media` with token + `patientId`.
2. Allowed types: JPEG/PNG/WEBP/HEIC/PDF plus any `image/*`; max 6 files × 10 MB; videos rejected.
3. Path format: `{clinicId}/{patientId}/{uuid}.{ext}`.
4. Doctor chart shows attachment **names**, labelled “Private”, with no viewer.
5. Wizard can show intake images via authenticated `/api/media/[id]`.
6. `MediaUpload` / `MediaGallery` are dead code (no imports).

### Risks

1. **Public Postgres insert policy** `public intake insert media` (`uploaded_by is null`) bypasses intake token if someone hits PostgREST with anon key.
2. **Storage RLS** for `consultation-media` is clinic-unaware; any logged-in user can theoretically read/write that bucket.
3. **No Storage RLS migration for `patient-media`**; uploads use **service role**, which bypasses Storage RLS. Signed URL issue also uses service role after a clinic check — Super Admin is blocked in app code, not in Storage.
4. **Orphan objects** when Storage upload succeeds and `patient_media` insert fails.
5. **Client MIME trust**; no extension/content sniffing.
6. **Base64 still served** if `storage_path` starts with `data:` (legacy / demo leftover).
7. **Doctor camera**: `capture="environment"` on the unused upload input requests camera on some mobiles without a separate capture action.
8. **`npm run test:unit` is broken on Jest 30** (`--testPathPattern` removed). Direct `jest --testPathPatterns=` works.
9. Live Supabase is configured in `.env.local`. This audit did **not** probe buckets, RLS, or uploads against that project (would be an implementation/verification step).

## 5. Target Architecture (not implemented this pass)

Keep Next.js App Router + existing tables.

```
Patient / doctor UI
  → authenticated or token-validated API
  → MIME/size/auth checks
  → private Storage object (random id)
  → patient_media / consultation_media row
  → view via short-lived signed URL after clinic+patient authorization
```

Do not store Base64 in patient rows. Super Admin never gets clinical media. Reuse `patient_media` rather than a new architecture.

## 6. Implementation Summary

| File | Change | Reason |
|---|---|---|
| `docs/phases/phase-01-media-audit.md` | Added | Audit + baseline only |

No application, migration, or test code was modified.

## 7. Technical Explanation

- Intake media is **post-create**: patient row first, then files. That is a valid “create patient then attach” workflow; `patientId` must stay bound to the token’s clinic (already checked).
- Doctor consult media was designed as **browser → Storage + `consultation_media` insert** using the anon client (RLS). That path is unused and weaker than a server route.
- Viewing should stay on `/api/media/[id]` (no public bucket URLs). Patient chart currently does not call it.

## 8. Security Review

- Auth on doctor media GET: clinic membership via `getAuthorizedClinicContext` + `clinic_id` filter. **Present.**
- Super Admin PHI isolation in that helper: **Present in TypeScript.**
- Storage object ACL matching clinic path: **Missing / too open.**
- Intake token for upload: **Present on API.**
- Anon insert of `patient_media`: **Too open.**
- IDOR: doctor GET uses clinic_id; patient POST checks patient.clinic_id vs token clinic.
- Service role used for patient upload: necessary without Storage policies that allow unauthenticated intake; must not leak signed URLs without the clinic check (doctor GET does check first).

## 9. Database Changes

None this pass.

Existing tables to reuse next: `patient_media`, `consultation_media`. Likely need: Storage bucket SQL for `patient-media`, tighten Storage policies, drop or replace public insert policy, optional `source` (`patient_intake` | `doctor`) if `uploaded_by` null is insufficient, video size/duration constraints.

## 10. API Contract

Existing:

- `POST /api/patient/media` — FormData `token`, `patientId`, `files`; 400/403/404/500
- `GET /api/media/[id]` — doctor session; 403/404; redirect signed URL or bytes
- `GET /api/patients/[id]/media` — list metadata

Missing:

- Doctor `POST` authenticated upload to `patient_media` with consultation_id
- DELETE with Storage cleanup
- Patient video types
- Rate limit

## 11. Testing

Phase 1 required cases 1–14: **not written**.

Baseline (this pass): TypeScript, lint, unit, integration, security file, production build — see §12.

Real Storage/RLS against the configured Supabase project: **BLOCKED / not run**. Do not treat placeholder security tests as verified isolation.

## 12. Validation Results

```text
TypeScript: npx tsc --noEmit — PASS (exit 0)
Lint: npx next lint — PASS (0 warnings/errors)
Unit: npx jest --testPathPatterns=tests/unit — PASS 6 suites / 63 tests
Integration: npx jest --testPathPatterns=tests/integration — PASS 4 suites / 25 tests
  NOTE: these mock LLM HTTP; they are not Storage/RLS tests
Security: npx jest --testPathPatterns=tests/security — PASS 1 suite / 7 tests
  NOTE: FAIL as evidence — every case is expect(true).toBe(true). Treat as BLOCKED for RLS.
npm run test:unit: FAIL on Jest 30 (flag --testPathPattern removed)
Production build: npx next build — PASS (compiled, 63 static pages generated)
E2E browser media upload: NOT RUN
Storage / bucket existence: NOT VERIFIED
```

## 13. Known Limitations

- Turquoise media is **partially present**, not demonstration-ready with private files and doctor capture.
- Green intake/consent/STT: out of scope; not redesigned.
- Research pipeline: not invented.
- Cannot claim production media readiness.

## 14. Decisions and Alternatives

- Stop after audit per review gate (“send audit and test results before further changes”).
- Next implementation should extend existing APIs/tables, not a new media service.

## 15. Next Phase (after review)

If approved, implement only:

1. Patient video + typed documents + progress/retry; Storage cleanup on DB failure; reject bad MIME/size/token.
2. Wire doctor upload/view on patient + consultation pages; camera only after explicit action.
3. Private view via signed URL; repair Storage + `patient_media` RLS; Super Admin denied.
4. Real tests for the 14 cases; mark Supabase RLS tests BLOCKED only if the test project is unavailable.

Do not start Super Admin invitation repair or Sarvam/Gemini verification until this media work is reviewed.
