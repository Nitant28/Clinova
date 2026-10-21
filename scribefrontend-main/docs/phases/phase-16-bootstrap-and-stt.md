# Phase 16: Configurable Super Admin bootstrap and real STT gate

## 1. Status

- Status: Partially complete / **BLOCKED ON OWNER INPUT** for real spoken STT
- Date: 2026-10-14
- HEAD still `ae04207` on `origin/main`; additional uncommitted work preserved
- Did **not** deploy, migrate hosted DBs, commit, or push
- Did **not** run `npm run bootstrap:admin` (would hit a live Auth project if `.env.local` is set)

## 2. Owner decisions recorded

1. Super Admin bootstrap stays **convenient** via environment variables. **No hardcoded default password** in code or sample docs.
2. **Real speech-to-text is mandatory for v1.** Mocks do not close this gate.

## 3. How to set your own Super Admin password (owner action)

Do this on your machine. Do not paste the password into chat, git, or tickets.

1. Edit gitignored `scribefrontend-main/.env.local` (copy from `.env.local.example` if needed).
2. Set:
   - `BOOTSTRAP_ADMIN_EMAIL` — the login you will use at `/admin/login`
   - `BOOTSTRAP_ADMIN_PASSWORD` — a unique password you choose, at least 8 characters
3. Also set `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` for the **intended** project (staging vs local).
4. From `scribefrontend-main/`: `npm run bootstrap:admin`
5. If the user already exists, the same command **updates** the password (this is how you rotate after the old public default leaked).
6. Sign in at `/admin/login` with the email and password you set. Then remove `BOOTSTRAP_ADMIN_PASSWORD` from the shell history if you exported it inline.

The script **exits 1** if email or password is missing or the password is shorter than 8 characters. It does not invent a default. Logs do not print the password, the service-role key, or the project URL.

## 4. Bootstrap verification (this session)

| Check | Result |
|---|---|
| `scripts/bootstrap-super-admin.js` requires env vars | PASS (code inspection) |
| `validateBootstrapAdminEnv` unit tests | PASS — `npx jest --testPathPatterns=tests/unit/bootstrap-admin-env` **4 passed, exit 0** |
| Live bootstrap against Auth | **NOT TESTED** (not run; would mutate an account) |
| GitHub `ae04207` still contains the old README/bootstrap default | FAIL until owner commits/pushes and makes the repo private; **rotate** if that password was ever used |

## 5. Real STT code path (inspection)

| Step | Implementation | Notes |
|---|---|---|
| Auth | `getAuthorizedClinicContext` + `verifyConsultationAccess` | Super Admin cannot use doctor clinic context for PHI |
| Consent | `hasActiveConsent(..., 'clinical_documentation')` | 403 `consent_required` if missing |
| Audio | multipart `audio` blob, max **50 MB**, MIME passed through (webm/wav/mp4/ogg/mp3) | No duration cap on audio (unlike video media) |
| Provider | `getSpeechToTextProvider()` — Sarvam if `SARVAM_API_KEY` or `AI_STT_PROVIDER=sarvam` | Header `api-subscription-key` (server-only) |
| Sarvam batch | `POST /speech-to-text/job/v1` `mode=translit`, `with_diarization=true`, poll 90s | Speaker IDs only if provider JSON has them |
| Sarvam REST fallback | `POST /speech-to-text` `mode=translit`, 60s timeout, retries | **No diarization** (`SARVAM_REST_NO_DIARIZATION`) |
| Gemini fallback | `transcribeAudioWithGemini` then `romanizeDocument` | **No diarization**; not a live proof |
| Empty/fail | consultation → `TRANSCRIPTION_FAILED`; audio not stored | Doctor can retry |
| Success | JSON transcript to client; consult → `PROCESSING`; audit **without** transcript text | Route does **not** write `transcript_text` |
| Client/DB | UI may PATCH `transcript_text`; **COMPLETED** sets `transcript_text` to **null** | Clinician must save/complete note separately; STT success ≠ final note |
| Timeouts vs Vercel | Route `maxDuration = 120`; batch 90s + REST 60s | Plan limits **UNVERIFIED** |

**Honest language behavior (code, not live speech):**

- `mode=translit` + `romanizeIndic` is **transliteration**, not translation. Unit test: Devanagari `कान` is not replaced with the English word “ear”.
- Latin/English characters are passed through.
- Speaker labels: **SPEAKER N** / provider ids only. Doctor/Patient are **not** inferred. REST and Gemini: no speaker labels.
- Live Hindi/English **spoken** output: **NOT TESTED**. Previous LIVE_STT silence HTTP 200 is **not** this gate.

## 6. Tests added (mocked — do not treat as live STT)

| Command | Exit | Meaning |
|---|---|---|
| `npx jest --testPathPatterns=tests/unit/sarvam-stt-adapter --detectOpenHandles` | **0** (8 passed) | Error mapping, romanize vs translate, speaker honesty |
| Live `LIVE_STT=1` | **not run this session** | Required for v1 PASS |

## 7. Checklist: real STT test (owner + isolated env)

Use a **short, consented, synthetic** recording (you and a colleague, or you speaking both Hindi and English). Do not use real patients. Do not commit the audio file (`*.wav` is gitignored).

**Environment variable names (no values):**

- `SARVAM_API_KEY` (required for default provider)
- Optional: `AI_STT_PROVIDER=sarvam`, `SARVAM_STT_MODEL` (default `saaras:v4`)
- Optional fallback: `GEMINI_API_KEY` or `GOOGLE_API_KEY`
- Isolated app: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` on a **non-production** project
- For the Jest probe only: `LIVE_STT=1`

**Adapter probe (not the clinical journey):**

```text
cd scribefrontend-main
LIVE_STT=1 npm run test:live-stt
```

Silence WAV is insufficient. Replace or extend the probe with your spoken file **locally**; do not check the audio into git.

**Clinical journey (required for v1 PASS):**

1. Isolated doctor login, synthetic patient, grant **clinical documentation** consent.
2. Record ~20–40s: Hindi sentence + English sentence, two speakers if testing diarization.
3. POST `/api/voice/transcribe` with `audio` + `consultation_id` (or use the doctor UI).
4. Review output: Hindi in **Roman script** (not Devanagari, not an English translation); English unchanged; speakers only if batch diarization returned ids.
5. Confirm audio is not in Storage; audit log has no transcript text.
6. Confirm note stays draft until the clinician saves/completes; `COMPLETED` clears `transcript_text`.

Until that review exists: **STT = BLOCKED**.

## 8. Release gate table (this phase)

| Gate | Status | Evidence |
|---|---|---|
| Bootstrap env required, no default password in working tree | PASS | Script + `validateBootstrapAdminEnv` 4/4 |
| Bootstrap live rotation | NOT TESTED | Script not executed |
| GitHub still has historical default password | FAIL / owner | `ae04207` public until you push fixes and lock the repo |
| Adapter unit tests (mocked) | PASS | See commands; **not** live STT |
| Real spoken STT + language review | BLOCKED | No consented spoken sample run this session |
| Consent before STT | PASS (code) | 403 without consent; not live-tested |
| Transcript retention / clinician approval | PASS (code) | No audio persist in transcribe route; COMPLETED nulls `transcript_text`; live journey NOT TESTED |
| Vercel STT duration | UNVERIFIED | |

## 9. Verdict

**BLOCKED ON OWNER INPUT** for v1 STT: configure `SARVAM_API_KEY` on an isolated project and run the spoken checklist above.

**NOT READY** to deploy.

Bootstrap convenience is preserved: you choose the password in `.env.local` and run `npm run bootstrap:admin`. Use that same command to **rotate** the Super Admin password after the old public default.
