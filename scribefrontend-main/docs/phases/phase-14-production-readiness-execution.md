# Phase 14: Production readiness execution

## 1. Status

- Status: Partially complete / Blocked on owner input
- Date: 2026-10-14
- Owner: engineering (local execution)
- Commit at audit start: `ae042076920c2cbd6b967302518029a02d0955cd` (`main` = `origin/main`)
- Remote: https://github.com/Nitant28/MediKiosk

## 2. Objective

Verify current source of truth, close deploy-blocking upload and secret-hygiene gaps that do not require hosted Supabase or production deploy, and record an honest release gate.

## 3. Baseline (inspected before further code changes)

### Source of truth

| Item | Finding |
|---|---|
| App root | `scribefrontend-main/` (Next.js 14.2.5 App Router) |
| Git | Present. Branch `main` tracking `origin/main`. Working tree clean at audit. |
| Authorship | HEAD by Nitant28. 338 tracked files. |
| Tracked env | Only `.env.local.example` and `.env.test.example`. Real `.env*` ignored. |
| Canonical migrations | `scribefrontend-main/supabase/migrations/001`–`013` |
| Combined SQL | `supabase/legacy/combined_all_migrations.sql` — legacy duplicate, not the apply path |
| Root `supabase/` | Local CLI temp/branches only; `.temp` gitignored |
| Hosting config | `vercel.json` (`framework: nextjs` only). No Render. |
| Demo fallback | Removed in `src/lib/config/env.ts`. `.env.local.example` still claimed demo mode (doc bug). |

### Workflow matrix

| Workflow | Entry | Implementation | DB/Storage | Providers | Tests | Limitation | Status at audit |
|---|---|---|---|---|---|---|---|
| Super Admin | `/admin/login`, `/api/admin/auth/*` | `requireSuperAdmin` | `profiles.platform_role` | none | live HTTP if `LIVE_MEDIA_RLS=1` | PHI isolation depends on migration 013 | Local live previously PASS; remote 013 not applied |
| Doctor session | `/login`, `/api/auth/login` | `@supabase/ssr` | `clinic_members` | none | unit clinic-membership | Cookie `medikiosk_clinic_id` | Code present |
| Clinic switch | Settings, `POST /api/session/clinic` | `resolveClinicMembership` | `clinic_members` | none | unit | Needs ≥2 memberships | Code present |
| Invitation | `/admin/invitations/new`, `POST /api/admin/invitations` | SHA-256 hash, 7-day expiry, plaintext token once | `invitations` | **no email** | mocked/security | Link-only | Email BLOCKED |
| Invite accept | `/invite/[token]`, `POST /api/invite/accept` | hash lookup | auth user + membership | none | public E2E invalid token PASS | Authenticated accept NOT TESTED in browser | Partial |
| Intake | `/intake/[token]`, `/api/patient/intake` | `resolveIntakeToken` | `patient_intake_links`, `patients` | none | public E2E invalid token PASS | Full submit NOT TESTED in browser | Partial |
| Queue / consult | doctor routes + `/api/consultations` | clinic-scoped | `consultations` | none | HTTP live if gated | Browser journey NOT TESTED | Partial |
| Media upload | `/api/patients/[id]/media`, `/api/patient/media` | service-role buffer `formData` | private buckets `patient-media` | none | unit + live RLS/HTTP | **50 MB through Next body; Vercel ~4.5 MB** | FAIL for staging video |
| STT | `/api/voice/transcribe` | Sarvam default, Gemini fallback + romanize | consult status | Sarvam/Gemini | live REST 200 on silence; no spoken Hindi | Spoken quality / diarization / binding NOT TESTED | Partial |
| Summary | `/api/summaries/*` | Gemini | notes | Gemini | mocked integration | Live clinical extraction NOT TESTED | Partial |
| Approval | consultation UI + APIs | clinician status | consultations/notes | none | HTTP partial | Browser approval NOT TESTED | Partial |

### Environment variable names (values never recorded)

**Client:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_DPO_NAME`, `NEXT_PUBLIC_DPO_EMAIL`

**Server:** `SUPABASE_SERVICE_ROLE_KEY`, `SARVAM_API_KEY`, `SARVAM_STT_MODEL`, `GEMINI_API_KEY` or `GOOGLE_API_KEY`, `AI_STT_PROVIDER`, `AI_SUMMARY_PROVIDER`, `GEMINI_*_MODEL`, `GROQ_API_KEY` (legacy JSON path), `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD`

**Tests only:** `LIVE_MEDIA_RLS`, `LIVE_STT`, `TEST_SUPABASE_*`, `E2E_BASE_URL`, `E2E_DOCTOR_*`, `E2E_ALLOW_REMOTE`

`validateProductionEnv` does not require Groq. README/CLAUDE.md still mention Groq as required — stale.

### GitHub

Repository is **public** as of this audit. Prior guidance asked for a **private** backup. Flag for owner.

`scripts/bootstrap-super-admin.js` contained a hardcoded default bootstrap password in source (also on GitHub). Treat as exposed; require env-only password; rotate any account created with that default.

## 4. Implementation in this phase (after baseline)

- Direct-to-private-Storage signed upload + server finalize (magic-byte / duration validation, orphan cleanup).
- Keep existing small `multipart` POST for tests and files under the serverless-safe threshold.
- Health endpoint without secrets.
- Remove bootstrap default password; correct `.env.local.example`; Vercel `maxDuration` for transcribe/finalize.
- Staging migration plan document (not applied).

## 5. Explicitly not done

- No hosted Supabase access or remote migration apply.
- No production or staging deploy.
- No real email provider.
- No database reset.
- Authenticated Playwright journey still needs isolated E2E credentials.
- Spoken-audio STT still needs consented synthetic speech.

## 6. Commands actually run (this session)

| Command | Exit |
|---|---|
| `npx tsc --noEmit` | 0 |
| `npm run lint` | 0 |
| `npm run test:unit` | 0 (99 passed) |
| `npm run test:integration` | 0 (34 passed) |
| `npm run build` | 0 |
| `npx playwright test` | recorded after run |
| Hosted migrations | not run |
| Production deploy | not run |

## 7. Rollback

Code-only: revert the commit that introduces signed-upload routes. No schema change in this phase. Direct-upload orphans: delete Storage objects under `{clinicId}/` that have no `patient_media` / `patient_media_staging` row (manual/ops).
