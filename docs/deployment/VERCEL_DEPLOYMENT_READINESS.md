# MediKiosk — Vercel Deployment Readiness

**Updated:** 2026-10-21 (master integration & hardening pass)
**App root:** `scribefrontend-main/` · **Repo:** `Nitant28/MediKiosk` · **Branch:** `main` @ `ae04207` (all work below is **uncommitted** in the working tree)
**Nothing was deployed, pushed, committed, or applied to any hosted database.**

Labels: **PASS** verified by a command or live call in this pass · **FAIL** confirmed problem · **BLOCKED** needs owner action/access · **NOT TESTED** not executed.

---

## 1. Verdict

**NOT READY for production. READY for a locked-down Vercel Preview only after the four owner actions in §2.**

The code-level blockers from the previous audit are fixed and verified locally (typecheck, lint, 324 tests, production build, live Sarvam + Gemini). What remains is owner-side: the repository is public, the working tree is not pushed, migration 014 (with RLS fixes) is not applied anywhere, and authenticated browser/RLS tests could not run because Docker Desktop failed to start on this machine.

---

## 2. Owner actions before a Preview deploy (in order)

1. **Make the GitHub repo private** (Settings → Danger zone → Change visibility). It is currently public (`GET https://api.github.com/repos/Nitant28/MediKiosk` → 200) and history contains an old bootstrap password sample. Rotate that password if it was ever used.
2. **Create a staging Supabase project** (never the production one) and apply migrations `001` → `014` in order. Back up first. `014` is required by this code (new columns, finalization lock, RLS fixes) — the app will fail on intake and the consultation screens without it.
3. **Commit and push the working tree** (review the diff first; `.env*` files are gitignored and must stay out).
4. In Vercel: Root Directory `scribefrontend-main`, Preview env vars pointing at the **staging** project (§4), Auth redirect URLs (§5). Then deploy Preview and run the checklist in §7.

---

## 3. Blockers from the previous audit — status

| ID | Previous issue | Now |
| --- | --- | --- |
| B1 | Vercel would build old `main`, not the working tree | **BLOCKED** (owner must commit/push) |
| B2 | Public repo | **BLOCKED** (owner) |
| B3 | Transcription accepted up to 50 MB through a function (Vercel limit ~4.5 MB) | **FIXED** — server cap 4.2 MB (`src/lib/ai/stt-policy.ts`), client refuses before upload, recorder uses 32 kbps Opus (~17 min per 4 MB). Tested (`transcribe-route.test.ts`, `voice-recorder.test.ts`). |
| B4 | Function duration | **Improved, plan check still BLOCKED.** Every AI call now has per-attempt timeouts and an overall deadline; STT budget 100 s inside `maxDuration = 120`. Extraction/follow-up/summary routes declare 45–60 s. Hobby plans may cap lower — confirm plan. |
| B5 | Migrations not applied | **BLOCKED** (owner) — now 001–014 |
| B6 | `validateProductionEnv` unused | Unchanged (P2): `/api/health` reports booleans. |
| B10 | Live Sarvam unverified | **PASS** — live synthetic Hindi+English, Batch diarization + translit (§6) |
| new | AI routes defaulted to `gemini-3.7-flash`, measured **~100 s/call** → every AI step timed out | **FIXED** — measured defaults `gemini-3.5-flash` (low thinking, ~1.4–3.9 s) → `gemini-flash-lite-latest` |

---

## 4. Environment variables (names only)

| Name | Where | Required | Notes |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Prod + Preview (different projects) | Yes (build + runtime) | Preview → **staging** project |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Prod + Preview | Yes | |
| `SUPABASE_SERVICE_ROLE_KEY` | Prod + Preview, server only | Yes | Never `NEXT_PUBLIC_` |
| `SARVAM_API_KEY` | Prod + Preview | Yes (STT) | |
| `GEMINI_API_KEY` (or `GOOGLE_API_KEY`) | Prod + Preview | Yes (extraction, follow-up questions, summaries) | Cross-border processing; gated by AI consent |
| `NEXT_PUBLIC_APP_URL` | Prod + Preview | Recommended | Base URL in admin-triggered password-reset emails (falls back to request origin) |
| `SARVAM_STT_MODEL` | optional | | default `saaras:v4` (`mode=translit`) |
| `SARVAM_DIARIZATION` | optional | | `batch` (default) or `off` |
| `STT_TOTAL_BUDGET_MS`, `STT_MAX_AUDIO_MB` | optional | | defaults 100000 / 4.2 |
| `AI_STT_FALLBACK` | optional | | `gemini` = opt-in fallback after a Sarvam failure, only with cross-border consent; labelled in UI |
| `GEMINI_JSON_MODEL`, `GEMINI_ANALYZE_MODEL`, `GEMINI_SUMMARY_MODEL`, `GEMINI_EXTRACTION_MODEL`, `GEMINI_STT_MODEL` | optional | | comma lists tried before the measured defaults |
| `GROQ_API_KEY` | **do not set** unless intended | | if set it replaces Gemini for extraction/follow-ups |
| `NEXT_PUBLIC_DPO_NAME`, `NEXT_PUBLIC_DPO_EMAIL` | optional | | `/privacy` |
| `DATABASE_URL`, `BOOTSTRAP_ADMIN_*`, `TEST_*`, `LIVE_*`, `E2E_*`, `NEXT_DIST_DIR` | **never on Vercel** | | scripts/tests only |

Local `.env.local` has the five required names set (values not read into this report). `GROQ_API_KEY` is empty — leave it unset on Vercel.

---

## 5. Supabase configuration

- **Migrations:** `scribefrontend-main/supabase/migrations/001…014`. `014_clinical_workflow_hardening.sql` adds: patient history columns, `consents.doctor_id` nullable (patient self-consent), consultation `region / follow_up / follow_up_meta / diagnosis_source / diagnosis_status / finalized_at / finalized_by`, a trigger that makes `COMPLETED` consultations immutable, and RLS fixes:
  - drops anon `SELECT` on pending **invitations** and on active **intake-link tokens** (both were enumerable with the public anon key);
  - adds `guard_profile_privileges` — a signed-in user could previously set their own `platform_role = 'super_admin'` through PostgREST;
  - fixes the clinics and intake-link policies whose unqualified column names compared a column with itself;
  - restricts the breach register to platform admins; adds clinic-scoped indexes.
  Rollback notes are in the file header. **Apply to staging first; re-run the live RLS tests (§7) before production.**
- **Auth URLs:** Site URL = deployment origin; redirect allow-list must include `https://<host>/auth/callback` (used by password-reset links → `/reset-password`). The callback now only accepts same-origin relative `next` paths.
- **Email:** invitations are copy-link only. Password resets use Supabase's built-in recovery email; configure custom SMTP for production volume.
- **Storage:** private buckets `patient-media`, `consultation-media` (migration 012). Media > 3 MiB already uploads directly to Storage via signed URLs.

---

## 6. Live provider verification (this pass)

Synthetic, fictional speech generated with Sarvam TTS `bulbul:v3`; no patient data. Command: `LIVE_AI=1 npx jest --testPathIgnorePatterns=never-match-this-path --testPathPatterns=tests/security/live/ai-pipeline` → **3/3 PASS** (run twice).

| Step | Provider/model | Measured | Result |
| --- | --- | --- | --- |
| STT, ear clip (Devanagari Hindi + English words) | Sarvam `saaras:v4` Batch, diarization on | 7.0 s | `SPEAKER 1 · Doctor Sahab mere left ear mein teen din se bahut dard hai aur kal raat se thoda discharge bhi aa raha hai.` — Roman script, English kept, no translation |
| STT, throat clip | same | 4.9 s | `Mera gala do hafte se kharab hai, nigalne mein dard hota hai aur awaaz bhi baith gayi hai.` |
| STT REST (probe) | `saaras:v4` translit | 0.6 s | same romanized text (`saarika:v2.5` without translit returns Devanagari — translit mode is required) |
| History extraction | Gemini `gemini-3.5-flash` | 3.7 s | `ear_pain`, `ear_discharge` with verbatim evidence; nothing invented |
| Follow-up questions (ear vs throat) | `gemini-3.5-flash` | 3.1–3.9 s | different, gap-specific questions per transcript (see test report) |
| Old default (before fix) | `gemini-3.7-flash` | **99.8 s** | root cause of "extraction not working" |

---

## 7. Preview verification checklist (after §2)

1. `GET /api/health` → booleans only.
2. Super Admin: create clinic → invite doctor → copy link → accept (new user) → doctor signs in. Repeat with an email that already has an account: must require that account's **current** password; must not change it.
3. Super Admin cannot open `/dashboard`, `/patients/*`, `/consultations/*`, `/api/media/*` (403/redirect). "Send reset email" works; there is no way to set a doctor's password.
4. Intake link → patient form (DOB, Throat tags) → queue token; doctor sees patient, allergies, DOB-derived age.
5. Consultation wizard: region (incl. Throat) → consent → record ~30 s synthetic/staff speech → transcript in Roman script → History auto-extract with quotes → Follow-up questions → answer one → "Update after answers" → Diagnosis (quick-pick or ICD search, working/confirmed) → Prescription (no pre-filled doses) → upload a photo and a >3 MB video → Review & sign.
6. Signed record is read-only; PATCH returns 409; transcript cleared.
7. Second clinic's doctor cannot read the first clinic's patient/consultation/media by URL.
8. Run `LIVE_MEDIA_RLS=1 npm run test:live-media` against the **staging** project.
9. Check Vercel function logs: no transcript or patient text.

---

## 8. Build & test gates (run in this pass, `scribefrontend-main/`)

| Gate | Command | Result |
| --- | --- | --- |
| Typecheck | `npx tsc --noEmit -p .` | **PASS** (exit 0) |
| Lint | `npm run lint` | **PASS** (no warnings) |
| Unit + integration + mocked security | `npx jest --testPathPatterns="tests/(unit\|integration\|security)"` | **PASS** 31 suites / 324 tests |
| Production build | `NEXT_DIST_DIR=.next-build npm run build` | **PASS** (separate dist dir because the owner's `next dev` held `.next`) — CSV + dosing rules traced into function bundles |
| Live AI (Sarvam + Gemini) | see §6 | **PASS** 3/3 |
| Live RLS / Storage | `LIVE_MEDIA_RLS=1 npm run test:live-media` | **BLOCKED** — Docker Desktop crashed (stale `dockerInference` socket), no local Supabase |
| Authenticated Playwright | `npm run test:e2e` | **BLOCKED** — same, plus Playwright browsers not installed (download not performed) |
| Public pages in browser | built-in browser against owner's dev server | **PASS** — login, forgot-password, invalid invite, invalid intake link render; `/auth/callback?next=@evil.com` lands on `/login`; unauthenticated API calls redirect to login |

---

## 9. Rollback

App: redeploy the previous Vercel deployment. Database: restore the pre-migration backup (014 adds columns/triggers/policies; dropping the triggers restores old write behaviour, but re-opening the dropped anon policies is not recommended). Keys: rotate service role, anon, Sarvam, Gemini if exposed.
