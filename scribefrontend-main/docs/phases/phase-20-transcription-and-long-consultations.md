# Phase 20: Diarized transcription, long consultations, and release fixes

## 1. Status

- Status: Completed
- Date: 2026-10-22
- Owner: Engineering
- Reviewed by: —
- Commit or branch: `main` (working tree, pushed by the owner)

## 2. Objective

Make speaker-labelled transcription reliable for real consultations of 10–30+ minutes. Verify the whole clinical flow end to end. Fix the defects found along the way.

## 3. What changed

| Area | Change |
|---|---|
| **Long consultations** | Recordings above ~1.9 MB (~8 min) upload straight to a private `consultation-audio` bucket with a one-time URL. `POST /api/voice/transcribe/jobs` then starts a Sarvam Batch job. The browser polls `GET /api/voice/transcribe/jobs` every 3 s, and each poll is one short request. The audio object is deleted once the transcript is saved or the job fails. Recording stops itself at 55 min. |
| **Sarvam resilience** | Every Batch step retries network drops and 5xx/429 responses. Sarvam REST refuses audio over 30 s, so long recordings skip it. A batch failure is reported as a provider error, which lets the backup run, instead of "audio rejected". Logs carry only a stage and an error code. |
| **Gemini backup** | Gemini now returns speaker-labelled segments. It runs by default when a key is configured (`AI_STT_FALLBACK=off` disables it), and only with the patient's cross-border AI consent. Its timestamps are dropped because they were unreliable. A transcript that stops early (under 0.8 characters per second of audio, for recordings over 3 min) is rejected rather than saved. |
| **Media dedupe bug** | Duplicate-file detection was scoped to the clinic, not the patient. Uploading bytes identical to another patient's file silently linked the consultation to that patient's record. It is now scoped per patient (migration 015). |
| **Follow-up questions** | Intake allergies, medicines and treatment tried are passed to the generator. It now asks to confirm or clarify them rather than asking again. |
| **Performance** | Middleware skips Supabase on public routes and skips the profile query on doctor and API routes. Auth context loads in one parallel round-trip, request-cached, with display names included. Admin auth is request-cached. Several pages had their query waterfalls removed. The 10 MB ICD dataset is lazy-loaded from disk instead of being bundled. |
| **Fixes** | Redirect loop for doctors with several clinics, a stale clinic cookie, or no access: new `/select-clinic` page. `/api/health` made public. Unauthenticated API calls get a JSON 401 instead of an HTML redirect. Dead refresh-token cookies are cleared. |

## 4. Database changes (applied to local and production, 2026-10-21/22, owner-authorized)

Each migration was applied in a single transaction with verification before commit.

- `014_clinical_workflow_hardening.sql`: workflow columns (region, diagnosis status/source, follow-ups, finalized_at/by), intake columns (address, emergency contact, prior treatment, reported medications, allergies), the finalized-consultation lock, the profile privilege guard, and indexes.
- `015_patient_scoped_media_dedupe.sql`: unique `(clinic_id, patient_id, content_sha256)` replaces `(clinic_id, content_sha256)`.
- `016_long_consultation_transcription.sql`: the private `consultation-audio` bucket (15 MiB, audio types only, no client policies) and `consultations.stt_job jsonb`.

## 5. Validation

```text
Unit + integration: 37 suites, 366 tests passed
Lint / TypeScript / production build: pass
Full browser E2E (local Supabase, real Sarvam/Gemini, background-job mode): pass, 2.1 min
  admin → clinic → invite → doctor signup/login → intake link → patient check-in with photo → token A-101
  → queue → chart → consent → recording (two-voice synthetic audio as microphone) → diarized transcript
  → extraction → follow-ups → photo + video upload → diagnosis → Rx → signed note; audio deleted afterwards
Live provider checks (synthetic audio only):
  STT bake-off, 3 cases × 2 runs: Sarvam 6/6 and Gemini 6/6 perfect speaker attribution; CER 2.0% / 1.8%; 8.9 s / 5.8 s
  107 s, 24 turns, two male voices: Sarvam 6.8 s, Gemini 9.4 s; both had all turns and all speaker changes
  10 min: Sarvam 22 s, 164 turns, every speaker change, to 9:57
  15 min: Sarvam 30 s, 247 turns, every speaker change, to 14:59
  30 min (5.35 MB): Sarvam background job 30 s after upload, 487 turns, every speaker change, to 29:59
  Gemini on looped long audio stopped after 25 s, which is why the completeness guard exists.
  Gemini on 2.6 min of distinct speech was complete (40/40 turns).
```

Re-run them with `npm run test:e2e:full` (needs local Supabase) and `LIVE_AI=1 npm run test:live-ai`. The long-audio checks are `tests/security/live/stt-long*.live.test.ts` and `stt-bakeoff.live.test.ts`.

## 6. Known limitations

- The Gemini backup for very long recordings depends on Gemini returning the whole transcript. Partial results are rejected, so the doctor retries rather than getting a silently short record.
- `vercel.json` gives the jobs route `maxDuration: 300`. Only the Gemini backup needs that window; Sarvam status checks are quick. If the Vercel plan caps functions lower, reduce it.
- If the tab is closed mid-transcription, the job finishes on the next status check, but nothing reopens polling yet. Retrying the recording works.
