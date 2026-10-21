# MediKiosk — End-to-End Test Report

**Date:** 2026-10-21 · **Code:** `main` @ `ae04207` + uncommitted working tree · **Environment:** Windows 11, Node 20.20.2, local only
**No production data was used. No hosted database, deployment or GitHub state was changed.**

Status legend: **PASS** (verified by the command/evidence shown) · **FAIL** · **BLOCKED** (reason + next action) · **NOT TESTED**.
"Mocked" means the route logic ran against an in-memory database or mocked provider; it is **not** proof of live RLS or live provider behaviour.

---

## 1. Commands run and results

| # | Command (in `scribefrontend-main/`) | Result |
| --- | --- | --- |
| 1 | `npx tsc --noEmit -p .` | **PASS** exit 0 |
| 2 | `npm run lint` | **PASS** "No ESLint warnings or errors" |
| 3 | `npx jest --testPathPatterns="tests/(unit\|integration\|security)"` | **PASS** 31 suites, 324 tests (was 19 suites / 147 tests before this pass; 14 old expectations were updated where behaviour intentionally changed) |
| 4 | `NEXT_DIST_DIR=.next-build npm run build` | **PASS** (3m09s); `indian_medicines.csv` and `dosing-rules.json` present in function trace files |
| 5 | `LIVE_AI=1 npx jest --testPathIgnorePatterns=never-match-this-path --testPathPatterns=tests/security/live/ai-pipeline` | **PASS** 3/3, run twice (real Sarvam + real Gemini, synthetic speech) |
| 6 | Scratch probes (Sarvam TTS→STT REST; Gemini model list; Gemini latency per model) | evidence in §4–§5 |
| 7 | `docker desktop start` | **FAILED** — Docker Desktop crash: stale `%LOCALAPPDATA%\Docker\run\dockerInference` socket ("The file cannot be accessed by the system"). Removal from Windows failed; WSL removal was blocked by the agent permission policy. |
| 8 | `LIVE_MEDIA_RLS=1 npm run test:live-media` | **BLOCKED** (needs local Supabase → Docker) |
| 9 | `npm run test:e2e` | **BLOCKED** (needs Docker-backed test accounts; Playwright browsers not installed — download not performed) |
| 10 | Built-in browser against the owner's running `next dev` (port 3000) | **PASS** for public pages (see §6) |

---

## 2. Workflow results

| # | Workflow | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Type checking | **PASS** | cmd 1 |
| 2 | Linting | **PASS** | cmd 2 |
| 3 | Unit tests | **PASS** | cmd 3 (`tests/unit/*`) |
| 4 | Integration tests | **PASS (mocked)** | cmd 3 (`tests/integration/*`) |
| 5 | Production build | **PASS** | cmd 4 |
| 6 | Browser E2E (authenticated) | **BLOCKED** | Docker down → no isolated Supabase/test accounts. Next: fix Docker (`wsl -d Ubuntu -- rm -f /mnt/c/Users/Shubh/AppData/Local/Docker/run/dockerInference`), `npx supabase start`, seed, `npx playwright install chromium`, `npm run test:e2e` with `E2E_DOCTOR_*`. |
| 7 | Authentication & invitation workflow | **PASS (mocked)** / live **BLOCKED** | `invitations.test.ts` (15 tests): new account; existing account requires its current password and is never modified; super-admin email refused; accepted 409 / revoked 410 / expired 410 + marked; single use; rollback on membership failure; resend rotates token and refuses accepted/revoked; revoke disables link. Invite page shows specific states (browser check: invalid). |
| 8 | Super Admin authorization & PHI isolation | **PASS (code + mocked)** / live **BLOCKED** | Password-setting backdoor removed (`reset-password` returns 410 for `password`, sends recovery email instead — tested). Admin audit page now `requireSuperAdmin` + operational columns only. `getAuthorizedClinicContext` rejects super admins (existing tests). Migration 014 blocks self-assigned `platform_role`. Live DB check needs staging. |
| 9 | Cross-clinic isolation | **PASS (mocked)** / live **BLOCKED** | follow-up, finalize, transcribe tests deny another clinic's consultation; existing `tenant_isolation.test.ts`; AI guard now verifies patient + consultation belong to the clinic. Live RLS (and 014's policy fixes) need staging. |
| 10 | Patient intake persistence & queue | **PASS (mocked)** | `patient-intake.test.ts`: DOB stored, no derived age; allergies/medications/prior treatment in real columns; only data-collection consent recorded; failed consent rolls back the patient; duplicate phone does not reveal another patient's name; double submit replays the same token; concurrent number collision retried (`23505`). |
| 11 | Consent enforcement | **PASS (mocked)** | Transcription requires `CONSULTATION_RECORDING` (intake consent no longer suffices); AI routes require `ai_processing`/`cross_border_ai`; Gemini STT fallback additionally needs cross-border consent. |
| 12 | Real transcription, synthetic Hindi-English | **PASS (live)** | §4 |
| 13 | Dynamic question generation | **PASS (live + mocked)** | §5; `follow-up-route.test.ts` (9), `follow-up.test.ts` (15) |
| 14 | Questions change with transcript | **PASS (live)** | §5 — ear vs throat transcripts give disjoint question sets |
| 15 | Media upload / completion / retrieval / unauthorized rejection | **PASS (mocked, pre-existing)** / live **BLOCKED** | existing media tests (signed upload, duplicate finalize, cross-clinic 404, super admin 403); new UI auto-uploads with retry. Live Storage needs staging. |
| 16 | Diagnosis selection & clinician confirmation | **PASS (unit + mocked)** | `ent-quick-picks-icd.test.ts`: every quick-pick code exists in ICD-10-CM 2022 with exact name (4 wrong/missing codes fixed); PATCH validates `diagnosis_source` / `diagnosis_status`; AI text never writes diagnosis fields. |
| 17 | Medication calculation | **PASS (engine, fixture rules)** / clinical rules **BLOCKED** | `dosing-engine.test.ts` with a fictional "Testamol" fixture: mg/kg, volume rounding, caps, daily max, missing inputs → blocked, unapproved rule → blocked, combinations never matched. **Shipped rules: 0** — needs clinician-approved rules. |
| 18 | Clinical note generation, editing, approval | **PASS (mocked)** | `consultation-finalize.test.ts`: finalize requires diagnosis + note; transcript cleared; `finalized_by/at`; repeat finalize idempotent; edits after signing 409; stale edit cannot overwrite a concurrently signed record. Wizard requires an explicit "I have reviewed" checkbox. |
| 19 | Error recovery / retries / duplicate submit | **PASS (mocked)** | STT outcomes distinguished (timeout 504 retryable, auth 503 non-retryable, empty 422, rejected audio 422, provider 502); retry without re-recording (hook keeps last blob in memory); in-flight guards on wizard, invite form, intake. |
| 20 | Performance | **PARTIAL** | AI/provider timings measured live (§4–§5). Page timings only for public pages on a dev server (§6). Authenticated page/navigation timings **BLOCKED** (no test accounts). |

---

## 3. Defects found and fixed in this pass

| Severity | Defect | Fix |
| --- | --- | --- |
| P0 | **"Application error" on every consultation detail page**: `toLocaleDateString(…, { timeStyle })` throws `Invalid option : timeStyle` (reproduced in Node) | Workspace rewritten; dates use `toLocaleString` |
| P0 | **Extraction "not working"**: default model `gemini-3.7-flash` took 99.8 s; no timeout/maxDuration → serverless timeout | Measured defaults + bounded timeouts for all AI calls |
| P0 | Extraction prompt never listed allowed detail options → every detail silently nulled | Schema-aware prompt + provider-enforced response schema + grounding |
| P0 | Invitation acceptance **reset the password of any existing account** with that email | Existing accounts must prove ownership; never modified |
| P0 | Super Admin "Set password" for any doctor (shown in plaintext) → impersonation → PHI | Removed; replaced with self-service recovery email |
| P0 | (RLS) any user could set own `platform_role`; anon could list invitation emails and **all active intake tokens** | Migration 014 |
| P1 | Intake consent insert always failed (`CROSS_BORDER_AI` violates check constraint; null doctor) and the error was ignored; AI/cross-border consent was bundled into one checkbox | Single honest consent; failure rolls back |
| P1 | Allergies/medications written into free text, never shown or checked | Real columns; shown in workspace/chart; fed to drug checks |
| P1 | Medication search: 20 hard-coded medicines with invented default doses; workspace defaulted unknown doses to "500 mg" | 246k-row catalogue, no default doses, governed dose engine |
| P1 | ICD search padded "no match" with cholera codes; returned internal index fields | Honest empty result, `{code,name}` only, auth required |
| P1 | Recording consent indistinguishable from intake consent server-side | `CONSULTATION_RECORDING` required |
| P1 | Provider failure reported as "No audible speech" | Classified errors |
| P1 | Finalized records editable via PATCH; double finalize race | Lock + compare-and-swap + DB trigger |
| P1 | Open redirects (`/auth/callback?next=@evil.com`, login `next`) | `safeNextPath` |
| P1 | Unauthenticated drug-interaction / comorbidity / medication / ICD routes | Clinic auth |
| P2 | Concurrent intakes collide on queue number | Retry on unique violation |
| P2 | Professional-summary fallback labelled as "gemini" | Honest `structured` provider label |
| P2 | Analysis debug log stored transcript text; audit metadata had diagnosis codes visible to admins | Sizes only; operational audit columns |

---

## 4. Live transcription evidence (synthetic speech)

Input sentences were fictional, written in Devanagari with English words, spoken by Sarvam TTS `bulbul:v3`, transcribed through the app's own adapter (`sarvamSpeechToText`, Batch with diarization, REST fallback):

| Clip | Time | Output |
| --- | --- | --- |
| Ear (`डॉक्टर साहब, मेरे left ear में तीन दिन से बहुत दर्द है, और कल रात से थोड़ा discharge भी आ रहा है।`) | 7.0 s | `SPEAKER 1 · 00:00–00:05.7 · Doctor Sahab mere left ear mein teen din se bahut dard hai aur kal raat se thoda discharge bhi aa raha hai.` |
| Throat (`मेरा गला दो हफ्ते से खराब है, निगलने में दर्द होता है और आवाज़ भी बैठ गई है।`) | 4.9 s | `SPEAKER 1 · 00:00–00:03.9 · Mera gala do hafte se kharab hai, nigalne mein dard hota hai aur awaaz bhi baith gayi hai.` |

Assertions: no Devanagari in output (transliterated, not left in Hindi script); `dard` present (not translated to "pain"); English `left ear`, `discharge` preserved. Speaker labels came from Sarvam Batch diarization (single synthetic speaker → `SPEAKER 1`); no Patient/Doctor role is invented. **Not yet verified:** real two-person consultation audio with background noise.

---

## 5. Evidence that follow-up questions come from the transcript

There is no question list in the code (`src/features/followup/follow-up.ts` contains only gap-category names). The route sends the **server-saved transcript**, doctor-confirmed history and answered questions; output is schema-validated, ungrounded facts are dropped, and re-asked questions are removed.

Live run 2 (`gemini-3.5-flash`):

| Transcript | Grounded facts | Questions generated |
| --- | --- | --- |
| Ear (3.1 s) | "Severe pain in the left ear for three days" · "Ear discharge starting since last night" | What does the discharge look like (e.g., clear, yellowish, or bloody)? · Are you experiencing any hearing loss, fever, or dizziness? · Have you put any drops or taken any medicine for the ear pain? |
| Throat (3.9 s) | "Throat has been bad/sore for two weeks" · "Pain on swallowing" · "Hoarseness/loss of voice" | Are you having any difficulty breathing or noisy breathing? · Do you have any fever, cough, or swelling in your neck? · Has the throat pain or voice change been getting worse over these two weeks? · Have you taken any medicines or remedies for your throat so far? · Do you have any known allergies to any medicines? |

Neither set asks about duration or side, which the transcripts already state. Mocked route tests additionally prove: no transcript → 422 and no model call; unchanged inputs → cached (one model call); a recorded answer is kept, sent back to the model, and never re-asked; finalized → 409; another clinic → 403; model failure → 503 with existing questions preserved.

---

## 6. Performance measurements

| Path | Measured | Notes |
| --- | --- | --- |
| Sarvam STT REST translit | 0.4–0.6 s | 4–6 s synthetic clips |
| Sarvam STT Batch + diarization (app path) | 4.9–7.0 s | bounded to 55 % of a 100 s budget, then REST |
| History extraction | 3.7 s | was 99.8 s with the old default model |
| Follow-up generation | 3.1–3.9 s | cached when inputs unchanged |
| `/login`, `/forgot-password`, `/api/health` | 327 / 264 / 252 ms | `next dev` on the owner's machine (not production numbers) |
| Consultation detail page | DB reads 4 sequential → 1 parallel batch | not timed (needs auth) |
| New consultation page | profile/patient/media reads parallelised | not timed |
| ICD search response | `{code,name}` only (previously full index objects) | |
| Authenticated navigation, queue, upload, finalize timings | **NOT MEASURED** | needs staging + test accounts; use Playwright `PERF` logs in `tests/e2e/public-portals.spec.ts` |

---

## 7. Remaining work and blockers

1. **Docker / local Supabase** → live RLS, Storage, authenticated Playwright, page timings (owner: remove the stale socket, then re-run cmds 8–9).
2. **Staging Supabase + migration 014** applied and live tests re-run.
3. **Clinical sign-off:** throat history schema, ENT quick-pick list, and any dosing rules (`data/medications/dosing-rules.json` ships empty).
4. Real-world STT check with consented staff speech (two speakers, noise).
5. The consultation workspace's follow-up panel uses an empty confirmed-history list (the wizard sends the confirmed history); acceptable but less precise.
