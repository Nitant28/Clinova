# Phase 17: Master release-hardening

## 1. Executive verdict

**BLOCKED ON OWNER INPUT** / **NOT READY** for staging deployment.

Mandatory gates still open: GitHub remains public at `ae04207` with a historical bootstrap password in tracked files; spoken STT was **not** executed this run (no consented Hindi+English recording reviewed); live RLS/Storage and authenticated browser E2E were **not** run against an isolated staging project; hosted migrations 001–013 were **not** applied.

This run **did** close a P0 unauthenticated LLM/transcript route, lock debug logs behind a doctor session, keep signed-upload duplicate-finalize protection, and re-run local typecheck/lint/unit/integration.

No commit, push, deploy, or hosted migration. Uncommitted working tree preserved. Live Auth bootstrap was **not** run in this phase.

HEAD: `ae042076920c2cbd6b967302518029a02d0955cd` on `main` → `origin/main`.

## 2. Work completed by workstream

### 1 — Secrets and bootstrap
- Tracked secrets remain only on **HEAD `ae04207`**: README sample password and historical `bootstrap-super-admin.js` default (values not repeated). Working tree uses env-only bootstrap.
- `.env` / `.env.local` gitignored. Do not push while the repo is public without first making it **private**.
- Owner already set a local password via env; GitHub history still needs containment.

### 2 — Real STT (v1 mandatory)
- Sarvam REST docs confirm: `POST https://api.sarvam.ai/speech-to-text`, header `api-subscription-key`, `mode=translit` for Romanization, **REST has no diarization** (Batch only). Matches `src/lib/ai/providers/sarvam/stt.ts`.
- Consent, no audio persist on transcribe route, COMPLETED clears `transcript_text`.
- Live spoken provider call **NOT TESTED this session** (blocked from autonomously sending audio to the provider). Run locally: `LIVE_STT=1 npm run test:live-stt` is **not** sufficient; use a short consented Hindi+English recording through the doctor UI.
- Env name: `SARVAM_API_KEY` in gitignored `.env.local` only.

### 3 — Authorization
- **Defect:** `POST /api/questionnaire/extract` (`/api/ai/extract-history`) accepted transcripts with **no session/consent**. Fixed: `guardAiConsent(..., 'clinical_documentation')` + audit without transcript text. UI already sent `patientId`.
- **Defect:** `POST /api/summaries/history-note` unauthenticated. Fixed: `getAuthorizedClinicContext`.
- **Defect:** `/api/debug/logs` exposed in-memory PHI logs to anyone when `NODE_ENV !== production`. Fixed: doctor session required; still 404 in production.
- Static medication/ICD search still unauthenticated (reference data, P2).

### 4 — Uploads
- Direct-upload + duplicate-finalize fix from Phase 15 retained.
- Live sign/PUT/complete / Vercel body limits: **NOT TESTED**.

### 5 — Clinical workflow
- Traced: intake token → queue → consult → consent → STT → extract → note COMPLETED. Live browser journey **NOT TESTED**.

### 6 — Invitations
- Link/token, SHA-256, 7-day, one-time. **No email.** Copy-link is the product unless owner adds a sender.

### 7 — Migrations
- 001–013 unchanged; do not apply without a named staging ref. See `docs/deployment/STAGING_MIGRATION_PLAN.md`.

### 8 — Performance
- Clinic switcher + `Promise.all` on settings already present. No unverified caching. Timings **UNVERIFIED**.

### 9 — Tests (this session)
See section 5.

### 10 — Deploy ops
- Root directory must be `scribefrontend-main`. `vercel.json` maxDuration is a **request**, not proof of plan. Health: booleans only. **No deploy.**

## 3. Files changed this phase (in addition to earlier uncommitted work)

| File | Reason |
|---|---|
| `src/app/api/questionnaire/extract/route.ts` | Auth + consent before sending transcript to LLM |
| `src/app/api/summaries/history-note/route.ts` | Doctor clinic session required |
| `src/app/api/debug/logs/route.ts` | Session required; fail closed |
| `tests/integration/extract-history.test.ts` | patientId + 401 guard test |
| `tests/integration/generate-note.test.ts` | Mock clinic context |
| `scripts/bootstrap-super-admin.ts` | Discriminated union for env errors |
| `src/lib/ai/providers/sarvam/stt.ts` | Doc comment aligning REST vs Batch diarization |
| `docs/phases/phase-17-master-release-hardening.md` | This report |

## 4. Confirmed defects and fixes

1. Unauthenticated history extraction (transcript → LLM) — **fixed**.
2. Unauthenticated history-note generation — **fixed**.
3. Unauthenticated debug log dump in non-production — **fixed**.
4. Duplicate finalize deleting Storage object — **fixed earlier**, tests kept.

## 5. Commands this session

| Command | Exit | Result |
|---|---|---|
| `npx tsc --noEmit` | **0** | |
| `npm run lint` | **0** | no warnings |
| `npm run test:unit` | **0** | **112 passed**, 14 suites |
| `npm run test:integration` | **0** | **35 passed**, 5 suites |
| `npm run build` | see below | |
| `LIVE_STT=1 npm run test:live-stt` | **not run** | external audio call blocked in this agent; owner must run |
| `npm run test:live-media` | **not run** | needs isolated `TEST_SUPABASE_*`, not the app project |
| Playwright E2E | **not run this session** | `npx playwright install chromium` then `npm run test:e2e` |
| Hosted migrations / deploy / git push | **not run** | |

## 6. Mocked vs live

| Kind | Status |
|---|---|
| Unit + mocked integration | PASS (112 + 35) |
| Live RLS/Storage | NOT TESTED |
| Live spoken STT | BLOCKED / NOT TESTED |
| Authenticated Playwright | NOT TESTED |

## 7. Tenant isolation

Code + migration 013 intent: Super Admin out of `is_clinic_member`; media paths clinic-prefixed. **Live retest NOT TESTED.**

## 8. STT remaining live steps (owner)

1. `SARVAM_API_KEY` in `.env.local` (never chat/git).
2. Isolated doctor + synthetic patient + **clinical_documentation** consent.
3. Record ~20–40s Hindi + English (consented, not a patient).
4. Transcribe in the doctor UI.
5. Review: Roman Hindi (not English translation), English unchanged, speakers only if Batch diarization returned ids.
6. Confirm no audio in Storage; completing the note clears `transcript_text`.

## 9. Upload / Storage

PARTIAL (unit/mocked). Live Vercel + signed PUT **NOT TESTED**.

## 10. Clinical / invitation E2E

NOT TESTED (browser). Invitations: link-only.

## 11. Migration prerequisites

Owner staging project ref still blank. Backup then 001–013. Rollback of 013 = restore backup.

## 12. Environment variables (names only)

| Name | Role |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | required, public |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | required, public |
| `SUPABASE_SERVICE_ROLE_KEY` | required, server |
| `SARVAM_API_KEY` | required for v1 STT, server |
| `AI_STT_PROVIDER` | optional, server |
| `GEMINI_API_KEY` / `GOOGLE_API_KEY` | summary + STT fallback, server |
| `AI_SUMMARY_PROVIDER` | optional, server |
| `BOOTSTRAP_ADMIN_EMAIL` | bootstrap only, server |
| `BOOTSTRAP_ADMIN_PASSWORD` | bootstrap only, server |
| `NEXT_PUBLIC_DPO_NAME` / `NEXT_PUBLIC_DPO_EMAIL` | optional, public |
| `GROQ_API_KEY` | optional legacy JSON LLM |
| `TEST_SUPABASE_*`, `LIVE_MEDIA_RLS`, `LIVE_STT`, `E2E_*` | tests only |

## 13. Owner decisions / blockers

1. Make GitHub **private** before pushing the working tree.
2. Name a **staging** Supabase project; authorize 001–013 there only.
3. Isolated E2E accounts (not production).
4. Run spoken STT checklist (v1 required).
5. Copy-link invitations unless you add email.
6. Vercel preview only after the above; Root Directory `scribefrontend-main`.

## 14. Remaining risks

| Sev | Item |
|---|---|
| P0 | Public git history still contains old bootstrap password sample |
| P0 | Spoken STT unverified |
| P0 | Live RLS / cross-clinic / Storage unverified on staging |
| P0 | Authenticated browser journey unverified |
| P1 | Vercel body/duration unproven |
| P1 | Unauthenticated medication/ICD search |
| P2 | Admin health page shows static “Operational” (not live) |

## 15. Next actions

1. **Highest priority:** GitHub → Settings → Change visibility → **Private**.
2. You run spoken STT locally (do not paste keys/audio here).
3. Create staging Supabase; do not use production for tests.
4. `npx playwright install chromium` then `npm run test:e2e` with isolated `E2E_*`.
5. Push this working tree only after the repo is private.

## Gate table

| Gate | Status |
|---|---|
| Typecheck / lint | PASS (exit 0 this session) |
| Unit | PASS 112 |
| Mocked integration | PASS 35 |
| Production build | recorded after this file if 0 |
| Unauthenticated extract-history | FAIL found → **fixed**; tests PASS |
| Live STT spoken | BLOCKED |
| Live RLS/Storage | NOT TESTED |
| Browser E2E | NOT TESTED |
| Email | N/A (link-only) |
| Staging migrate | BLOCKED |
| GitHub private | BLOCKED |
