# Prototype: patient → consult → Gemini STT → persisted transcript

**Date:** 2026-09-18  
**Status:** Working prototype (not production)

## What was implemented

End-to-end demo path:

1. Add patient (`/patients/new`)
2. Open patient
3. Start consultation (existing wizard)
4. Start/Stop recording (one in-memory Blob)
5. One POST to `/api/voice/transcribe`
6. Server calls Gemini (server-side key only)
7. Diarized transcript saved on the consultation + `consultation_recordings`
8. Transcript shown in the wizard, patient page, and consultation page after refresh

## Files changed

- `src/lib/ai/gemini-stt.ts` (new)
- `src/app/api/voice/transcribe/route.ts` (Sarvam → Gemini + persist)
- `src/features/voice/client/transcribe-client.ts`
- `src/features/voice/hooks/useAudioRecorder.ts`
- `src/features/voice/types.ts`, `errors.ts`
- `src/features/encounters/components/ConsultationWizard.tsx`
- `src/features/patients/components/NewPatientForm.tsx` (new)
- `src/app/(doctor)/patients/new/page.tsx` (new)
- `src/app/(doctor)/patients/page.tsx`
- `src/app/(doctor)/patients/[id]/page.tsx`
- `src/app/(doctor)/consultations/[id]/page.tsx`
- `src/app/(doctor)/layout.tsx` (DEMO/PREVIEW banner)
- `src/components/clinical/TranscriptView.tsx` (new)
- `src/types/database.ts`
- `src/lib/db/supabase/preview.ts`
- `src/app/api/summaries/analyze/route.ts` (shared Gemini key helper)
- `supabase/migrations/003_consultation_recordings.sql`
- tests + `.env.local.example`

## Database changes

New migration `003_consultation_recordings.sql`:

- `consultations.transcript_text`
- table `consultation_recordings` (metadata + transcript, **no audio bytes**)

Raw audio is **not** stored. Next production step: object storage.

If Supabase is not configured, the in-memory preview DB is used (survives page refresh while `next dev` is running). It is labeled DEMO/PREVIEW.

## Gemini integration

- Key: `GEMINI_API_KEY` or fallback `GOOGLE_API_KEY` (server only)
- Models tried in order: `GEMINI_STT_MODEL` if set, then `gemini-2.5-flash`, `gemini-2.0-flash`, `gemini-3.1-flash-lite`
- Prompt: complete transcription + Doctor/Patient labels when the dialogue supports it; `Speaker:` if unclear; no summary

## Recording / transcription flow

MediaRecorder chunks in memory → stop → one Blob → one POST → Gemini → Postgres/preview insert.

## Tests

See Jest unit/integration. Browser microphone cannot be automated here.

## Production security gaps (not complete)

- Preview/PREVIEW_USER identity still exists when Supabase env is missing
- Middleware still skips real login
- RLS not re-verified live
- Audio not stored; Gemini is a US/cross-border processor
- Do not use with real patient data until Phase 2 auth is done

## Manual demo

1. `cd scribefrontend-main && npm run dev`
2. Open `/patients/new`, add **Test Patient**, save
3. Open the patient → New Consultation → consent → Continue
4. Start Recording, speak 20–60s, Stop Recording
5. Wait for transcript
6. Refresh, open the patient again — transcript still there
