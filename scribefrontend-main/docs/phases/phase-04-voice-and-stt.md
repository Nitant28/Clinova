# Phase 04: Voice recording and STT foundation

## 1. Status

- Status: Partially complete (slice A: browser recorder; prototype STT persist via Gemini — **not** production audio storage)
- Date: 2026-09-18
- Owner: Engineering
- Reviewed by: Pending
- Commit or branch: Working tree

## 2. Objective

Build a provider-independent voice pipeline: browser recording ≠ upload ≠ transcription ≠ clinical extraction. Batch mode for v1. No final STT vendor lock-in.

**This increment (slice A):** microphone → one Blob; transcribe **once** after stop. No growing-buffer interval.

## 3. Requirements Covered

- Mic → Blob in `BrowserAudioRecorder`
- Recording UI state helpers
- No repeated growing-buffer upload
- Explicit `TranscriptResult` statuses in the transcribe **client**
- Unit tests for recorder helpers, fake MediaRecorder, empty vs failed STT HTTP

**Not yet (production Slice B):** object storage of raw audio, `SpeechToTextPort` vendor lock-in removal, pause/resume in the wizard UI

## 4. Current System Before This Phase

`useAudioRecorder` mixed MediaRecorder with `fetch('/api/voice/transcribe')` every 15s using the full accumulated WebM. Transcripts in React state. No audio storage. `consultation_media` is image/video only.

## 5. Target Architecture

```
Voice UI → AudioRecorder → Blob
  → RecordingService → Storage + recordings row   (later)
  → TranscriptionService → SpeechToTextProvider  (later)
  → transcripts row
  → questionnaire extraction
```

Slice A implemented path:

```
Voice UI → BrowserAudioRecorder → Blob
  → requestTranscription (existing POST /api/voice/transcribe, once)
  → React transcript state
```

## 6. Implementation Summary

| File | Change | Reason |
|---|---|---|
| `src/features/voice/types.ts` | Languages, `TranscriptResult` | Shared voice types |
| `src/features/voice/errors.ts` | `VoiceError` | Typed recorder failures |
| `src/features/voice/client/audio-permissions.ts` | Mic permission | Isolated from STT |
| `src/features/voice/client/audio-recorder.ts` | `AudioRecorder` / `BrowserAudioRecorder` | Mic → Blob only |
| `src/features/voice/client/recording-state.ts` | Elapsed / UI state | UI not mixed with HTTP |
| `src/features/voice/client/transcribe-client.ts` | One HTTP transcribe call | Temporary adapter, not Sarvam SDK |
| `src/features/voice/hooks/useAudioRecorder.ts` | Compose recorder + one transcribe on stop | Remove 15s interval |
| `ConsultationWizard.tsx` | Drop `chunkIntervalMs` | Batch v1 |
| `tests/unit/voice-recorder.test.ts` | Unit tests | Recorder without real mic |

## 7. Technical Explanation

- **Recorder:** `start` requests the mic, starts `MediaRecorder` with 1s timeslices (so stop still gets a complete WebM). Chunks stay in memory. `stop` concatenates **once** and returns a Blob. No `fetch`.
- **Hook:** owns elapsed clock and transcript React state. After `stop`, calls `requestTranscription` **once**.
- **Transcribe client:** maps blob-too-small and HTTP failures to `status: 'failed'`. HTTP 200 with blank text is `status: 'completed', text: ''` (silence ≠ error).
- **Concurrency:** overlapping 15s jobs removed. Starting again stops the previous recorder to release the mic.
- **Idempotency:** still none at API layer (same as before). One client request per stop.
- **Retry:** none in this slice.

## 8. Security Review

- Transcribe still uses cookie session + `guardAiConsent(..., 'ai_processing')` when `patientId` is sent.
- Audio still not stored (no new storage attack surface).
- No service-role.
- Blob is not logged.
- Auth preview bypass unchanged (Phase 2).
- IDOR: unchanged (patient_id + RLS/consent on server).

## 9. Database Changes

None. No `recordings` table yet. Do not reuse `consultation_media` for audio without a later migration.

## 10. API Contract

Unchanged: `POST /api/voice/transcribe` (alias `/api/transcribe`).

Client now calls it **once per recording** instead of every 15s plus stop.

## 11. Testing

- Unit: mime helpers, BrowserAudioRecorder with fake MediaRecorder, transcription client empty vs failed vs too-short
- Integration / e2e / RLS / load: not in this slice
- Manual: record in wizard, confirm one network call to `/api/voice/transcribe` after Stop (not during recording)

## 12. Validation Results

```text
TypeScript: PASS
Lint: PASS
Unit tests: PASS (83 total, including 12 new voice tests)
Integration tests: PASS (included in Jest)
E2E tests: none exist
Security review: PASS for this slice (no schema/RLS change; STT still consent-gated)
Manual verification: FAIL (not run — no microphone/Sarvam in this session)
```

## 13. Known Limitations

- No live captions while recording (intentional batch v1)
- Wizard does not expose pause/resume (recorder class supports it)
- STT still Sarvam inside the **server** route; provider interface not extracted
- Transcript not persisted
- Extraction still `{ detected: [] }` on Groq failure
- `onChunkTranscribed` removed from the hook (unused by wizard)

## 14. Decisions and Alternatives

- Batch-on-stop vs keep 15s interval: interval rejected (ADR-003)
- Move STT out of the hook entirely this slice: rejected to keep wizard working with a one-line options change
- New DB tables: deferred until storage slice

## 15. Next Phase

**Slice B (still Phase 4):** upload Blob to Storage + recording metadata (after storage policy design / Phase 2 overlap).

**Slice C:** `SpeechToTextProvider` + mock; move Sarvam HTTP out of the route into `sarvam.provider.ts`.

Do not start Phase 5 until batch STT is stable. Do not pick a production STT vendor (Phase 12).
