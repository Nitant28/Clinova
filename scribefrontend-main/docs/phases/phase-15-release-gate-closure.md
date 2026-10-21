# Phase 15: Release gate closure

## 1. Status

- Status: Partially complete / **BLOCKED ON OWNER INPUT**
- Date: 2026-10-14
- Owner: engineering (local review only)
- Branch: `main` tracking `origin/main`
- HEAD: `ae042076920c2cbd6b967302518029a02d0955cd` (Nitant28)
- Remote: https://github.com/Nitant28/MediKiosk
- Verdict: **NOT READY** for staging deployment. **BLOCKED ON OWNER INPUT** for GitHub privacy, credential rotation, staging project ref, E2E identities, STT/email scope, and preview deploy.

This phase did **not** deploy, apply hosted migrations, commit, push, change repository visibility, or rotate external credentials.

## 2. Objective

Produce an evidence-backed staging-readiness package: Git/secret exposure, upload-security trace, deployment assumptions, local test inventory, and a staging-only migration procedure.

## 3. Task A — Git and secret exposure

### Working tree (this session)

`git status -sb`: `main...origin/main` with **uncommitted** Phase 14/15 work (preserved). Not staged.

Uncommitted modifications include signed-upload routes, bootstrap default-password removal, README placeholder, health route, and these docs.

HEAD remains `ae04207` until the owner commits.

### Ignore rules (verified)

| Path | Result |
|---|---|
| `scribefrontend-main/.env` | ignored (`.gitignore` `.env`) |
| `.env.local` | ignored (`.env.*`) |
| `.env.test` | ignored (`.env.*`) |
| Tracked env-like | `.env.local.example`, `.env.test.example`, `next-env.d.ts`, `src/lib/config/env.ts` |

**History:** `git log --all -- '*env*'` only shows `ae04207`. Example files were committed; live `.env` / `.env.local` were **not** found in that history. That does **not** prove a secret never existed in a file that was later deleted; this repo currently has a single commit.

### Hardcoded credentials (locations only — values not repeated)

| Severity | Location | Note |
|---|---|---|
| P0 | `scribefrontend-main/README.md` on **HEAD `ae04207`**, Super Admin env sample | Literal bootstrap password was in the public clone. Working tree now uses placeholders. **Still present on GitHub until the owner commits and pushes.** |
| P0 | `scribefrontend-main/scripts/bootstrap-super-admin.js` on **HEAD `ae04207`** | Default password fallback. Working tree requires `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD`. **Still on GitHub until pushed.** |
| Info | Making the repo private does **not** invalidate a password that was used. Rotate any account created with that default. Rewriting Git history is optional and is an owner decision. |

No live `SARVAM_API_KEY`, `GEMINI_API_KEY`, or `SUPABASE_SERVICE_ROLE_KEY` values were found in tracked source (only env *names*).

### Owner instructions (not performed)

1. GitHub → `Nitant28/MediKiosk` → Settings → General → Danger zone → **Change repository visibility** → Private.
2. If the default bootstrap password was ever used: set a new admin password in the **same** Auth project via Dashboard or `BOOTSTRAP_ADMIN_PASSWORD=<new> npm run bootstrap:admin` against that project only. Invalidate sessions.
3. After local README/bootstrap fixes are committed **by the owner**, push `main`. Assume `ae04207` remains public history.
4. Confirm no Vercel/Supabase keys were pasted into Issues, chat, or this repo.

## 4. Findings by severity

### P0

- Public GitHub + historical bootstrap password in README and bootstrap script on `ae04207`.
- Staging migrations 001–013 **not applied** (no project ref). Live RLS/Storage **not run this session**.
- Duplicate finalize of the **same** Storage path previously **deleted** the object while leaving the DB row (broken retrieval). **Fixed in working tree**; covered by a new unit test.
- Direct upload + Vercel behavior **not proven** on a deployed preview.

### P1

- Authenticated browser journey untested. Playwright Chromium missing in the last E2E attempt (Phase 14); **not re-run here**.
- Spoken STT and email remain owner product decisions.
- `vercel.json` `maxDuration` is a request, not proof of plan limits.
- Signed-upload PUT size is not enforced by the sign route; finalize rejects oversize after download (storage fill / timeout residual).

### P2

- `npm ci`, full typecheck, lint, unit 99, integration 34, production build: **not re-run in Phase 15**. Do not treat Phase 14 results as this session.
- `reuseExistingServer: true` in Playwright can hit a stale `next start` without new routes.

## 5. Task B — Upload security trace

Bucket: `patient-media` (private per migration 012). Paths:

- Doctor: `{clinicId}/{patientId}/{uuid}.{ext}` (`patientObjectPath`)
- Intake staging: `{clinicId}/intake/{intakeLinkId}/{uuid}.{ext}`

Service role is used only in `src/lib/db/supabase/service.ts` (server). Browser uses a **short-lived signed upload URL + token**, then JSON complete. Anon JWT is not granted Storage write policies (012 removed authenticated/public object policies).

### Small files (≤ `SERVERLESS_SAFE_UPLOAD_BYTES` = 3 MiB)

`MediaUpload` / intake → `POST /api/patients/[id]/media` or `POST /api/patient/media` (multipart) → `ingestDoctorMedia` / `stagePatientMedia` → service-role `upload` → DB insert, `uploadWithRollback` on persist failure.

Auth: `getAuthorizedClinicContext` + `verifyPatientAccess` (patient `clinic_id` must match session clinic; Super Admin is not a clinic member for PHI). Intake: `resolveIntakeToken` only.

Client cannot supply `clinicId`, `patientId`, `storagePath`, or `duration_seconds`.

### Large files

1. `POST .../media/sign` JSON `{ fileName, mime, byteSize, consultationId? }`  
   - Doctor: session + patient access + optional consultation match (clinic, patient). Path minted server-side. `assertDeclaredUpload` (allowlist + size).  
   - Intake: valid token; path under that link.
2. Browser `PUT` **directly to Supabase Storage** (not Vercel body).
3. `POST .../media/complete` downloads the object via service role, `assertValidMediaFile` (magic bytes, MIME vs contents, size, ISO-BMFF duration; WebM without parseable duration **rejected**). Inserts metadata. Does not trust client duration.

Finalize rejects paths that do not start with `{clinicId}/{patientId}/` or `{clinicId}/intake/{linkId}/`.

### Defect corrected this phase

Duplicate finalize matching `content_sha256` used to `remove(storagePath)` even when that path **was** the surviving row. Concurrent/retry finalize could 404 downloads afterward.

Now: remove only if an existing row points at a **different** path (true duplicate content). On persist errors, remove only if **no** row claims that `storage_path`.

### Remaining upload gaps (not claimed PASS)

- Live sign/PUT/complete against Storage: **NOT TESTED**
- Expired signed URL: **NOT TESTED** (Supabase default expiry; client does not set TTL in `createSignedUploadUrl`)
- Cross-clinic live: **NOT TESTED this session**
- Vercel 4.5 MB vs 3 MiB threshold: **assumption**, not measured on Vercel
- Finalize downloads the full object into the serverless function (memory/time)

Download: `GET /api/media/[id]` → clinic-scoped row + path prefix + 120s signed GET. Super Admin should fail clinic context.

## 6. Task C — Deployment assumptions (unverified on Vercel)

| Request | Path |
|---|---|
| Auth, sign, complete, multipart < 3 MiB, transcribe, HTML | Vercel / Next.js |
| Large file bytes | Direct to Supabase Storage signed URL |
| Object bytes on finalize | Vercel downloads from Storage |

`vercel.json`: `framework: nextjs`; `maxDuration` 120 on transcribe, 60 on complete. Route `export const maxDuration` matches transcribe (120) and complete (60).

**Assumptions to verify on the actual Vercel plan:** Hobby often caps duration well below 120s; Pro commonly 60s; 120s may need a plan that allows it. Request body ~4.5 MB for functions. `functions` keys use `src/app/api/.../route.ts` relative to `scribefrontend-main` as Root Directory — confirm in the Vercel project UI.

Service-role must be a Vercel **server** env var, never `NEXT_PUBLIC_`.

## 7. Task D — Test readiness

From `scribefrontend-main/`:

| Check | Command |
|---|---|
| Clean install | `npm ci` |
| Typecheck | `npx tsc --noEmit` |
| Lint | `npm run lint` |
| Unit | `npm run test:unit` |
| Mocked integration | `npm run test:integration` |
| Live RLS/HTTP | `LIVE_MEDIA_RLS=1 npm run test:live-media` (requires gitignored `.env.test` isolated `TEST_SUPABASE_*`, not production) |
| Live STT | `LIVE_STT=1 npm run test:live-stt` |
| Build | `npm run build` |
| Playwright | `npx playwright install chromium` then `npm run test:e2e` |

Playwright browsers: Chromium build **1248** (`playwright.config.ts` Desktop Chrome). If missing:

```text
cd scribefrontend-main
npx playwright install chromium
```

On Windows, system deps are bundled in the browser zip; Linux CI needs `npx playwright install-deps chromium` as well.

E2E refuses `supabase.co` / `vercel.app` / `medikiosk.org` unless `E2E_ALLOW_REMOTE=true`. Authenticated spec requires `E2E_DOCTOR_EMAIL` and `E2E_DOCTOR_PASSWORD`.

### Commands actually run in Phase 15

| Command | Exit | Result |
|---|---|---|
| `git status` / `git log` / `git check-ignore` | 0 | Evidence in Task A |
| `npx jest --testPathPatterns=tests/unit/media-direct-upload --detectOpenHandles` | **0** | **6 passed** (includes duplicate-finalize regression) |
| `npm ci`, `tsc`, `lint`, full unit/integration, `build`, Playwright, live RLS | **not run** | Do not copy Phase 14 numbers here |
| Hosted migrations / deploy | **not run** | |

## 8. Task E — Staging migration procedure (BLOCKED until owner names the project)

Canonical files: `scribefrontend-main/supabase/migrations/001` … `013` in numeric order.

Do **not** apply `legacy/combined_all_migrations.sql` on a DB that already has versioned migrations.

No `CREATE EXTENSION` / `DROP TABLE` / `TRUNCATE` in 001–013. 012 **drops** open Storage and `patient_media` policies and forces buckets `public = false`. 013 **replaces** `is_clinic_member` (excludes `super_admin`) and adds `check_consultation_media_tenant`.

Legacy vs app: 001 models `patients.doctor_id`; 004+ introduce clinics/membership. Staging should be a **new empty** project or a known empty clone, not production.

### Steps requiring owner (BLOCKED)

1. Create a **separate** staging Supabase project. Write the **project ref** here: `________________`.
2. Confirm it is not production. Backup if it is not empty.
3. Authorize apply of 001–013 only on that ref.
4. After apply: private buckets, 013 function/trigger, live tests with `TEST_SUPABASE_*` pointing **only** at staging.
5. Rollback of 013 = **restore backup**, not reverse SQL (would re-open Super Admin PHI).

See also `docs/deployment/STAGING_MIGRATION_PLAN.md`.

Required env on staging app (names only): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, plus STT keys if STT is in v1.

## 9. Release gate table (Phase 15)

| Gate | Status |
|---|---|
| Git backup exists | PASS (`ae04207` on origin) |
| Repo private + password rotated | BLOCKED (owner) |
| Working-tree secret hygiene | PARTIAL (README/bootstrap fixed locally, not on origin) |
| Typecheck / lint / full unit / integration / build | NOT TESTED this session |
| Direct-upload unit (incl. duplicate finalize) | PASS (6/6, exit 0) |
| Live RLS/Storage / cross-clinic | NOT TESTED |
| Hosted 001–013 | BLOCKED |
| Browser E2E | NOT TESTED (install Chromium first) |
| Spoken STT | BLOCKED (sample or exclude v1) |
| Email | BLOCKED (link-only unless owner approves a sender) |
| Vercel preview | NOT TESTED / not authorized |
| Performance | UNVERIFIED |

## 10. Owner decisions still required

1. Authorize making GitHub **private** and rotating the bootstrap credential if it was used or exposed.
2. Provide staging Supabase **project ref** and authorize 001–013 **only** there.
3. Isolated Super Admin, Clinic A doctor, Clinic B doctor, synthetic intake (not production).
4. v1 STT: mandatory (then consented spoken sample) or **excluded**.
5. v1 invitations: copy-link OK or real email required.
6. Authorize **preview-only** Vercel with Root Directory `scribefrontend-main`.

## 11. Final verdict

**BLOCKED ON OWNER INPUT**

**NOT READY** for staging deployment: authorization/live RLS, browser E2E, and hosted configuration remain untested; GitHub still public at `ae04207` with a historical bootstrap password in tracked files.

## 12. Implementation summary (narrow)

| File | Change |
|---|---|
| `src/lib/media/pipeline.ts` | Do not delete a Storage object that is still referenced after duplicate finalize / persist error |
| `tests/unit/media-direct-upload.test.ts` | Regression: retry finalize keeps the object |
| `README.md` | Remove literal bootstrap password from sample env |
| `docs/phases/phase-15-release-gate-closure.md` | This report |
| `docs/README.md` | Link to this phase |

## 15. Next phase

Owner: private repo + rotate if needed. Then isolated staging + live RLS + Playwright Chromium + upload sign/PUT/complete on staging. Do not promote to production until those gates have repeatable evidence.
