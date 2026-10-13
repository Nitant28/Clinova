# Voice and STT architecture

**Status:** Frozen design. **Slice A implemented:** `BrowserAudioRecorder` (mic → Blob) and **one** transcribe after stop. Storage, `recordings` table, and `SpeechToTextProvider` are not implemented.  
**Date:** 2026-09-13  
**STT vendor:** Not selected for production. Sarvam is the **current adapter**, behind a future `SpeechToTextProvider` interface.

---

## 1. Frozen voice decisions

1. Recording, audio storage, speech-to-text, transcript processing, and clinical extraction are **separate modules**.
2. v1 transcription mode is **batch**: start → record locally → stop → one Blob → upload once → transcribe once.
3. Repeatedly uploading a growing WebM buffer every 15 seconds is **not streaming**. It is discarded for the professional design.
4. True streaming (partial transcripts, reconnect, backpressure) is **Phase 12+** only if a provider and product need justify it.
5. Audio bytes live in **object storage**. Postgres stores metadata only.
6. STT output is text (+ metadata). It never writes `diagnosis = "diabetes"`.
7. Empty transcript ≠ failed transcription. Use explicit statuses.
8. Final STT model is chosen after the workflow works and is measured (accuracy, Indic languages, latency, cost, privacy, load).

---

## 2. Target pipeline

```
Patient/doctor presses Start
        ↓
Browser microphone permission
        ↓
AudioRecorder (browser only) → local Blob
        ↓
RecordingService → recording metadata row (status: created → uploading → uploaded)
        ↓
Object storage (e.g. encounter-audio/{encounterId}/{recordingId}.webm)
        ↓
TranscriptionService → SpeechToTextProvider → transcript row
        ↓
Questionnaire extraction service → runtime + domain validation
        ↓
Human review (patient/doctor)
        ↓
Only then: encounter clinical fields / note
```

**Statuses (recordings and jobs):** `created` | `uploading` | `uploaded` | `queued` | `processing` | `completed` | `failed` | `cancelled`

**Result types (never collapse failure into empty success):**

```ts
type ExtractionResult<T> =
  | { status: 'completed'; data: T }
  | { status: 'failed'; errorCode: string; message: string }
```

---

## 3. Module responsibilities

| Module | Owns | Must not |
|---|---|---|
| `AudioRecorder` | Mic permission, start/pause/resume/stop, chunks, duration, local errors | Call Sarvam/Groq, write Postgres, extract symptoms |
| Recording service | Recording row, encounter link, upload auth, status, ownership | Choose diagnosis |
| Storage | Bytes in bucket; path in DB | Transcribe |
| Transcription service | Provider selection, retries, language, saving transcript | Clinical meaning |
| `SpeechToTextProvider` | Audio → `TranscriptionResult` | App-wide coupling to Sarvam |
| Questionnaire extraction | Text → structured answers + validation | Own the microphone |

Provider interface (to implement in Phase 4, not now):

```ts
export interface SpeechToTextProvider {
  transcribe(input: {
    audio: Blob | Buffer
    mimeType: string
    language?: string
  }): Promise<TranscriptionResult>
}

export type TranscriptionResult = {
  text: string
  language?: string
  durationMs?: number
  providerRequestId?: string
}
```

Implementations later: Sarvam, mock for tests, optionally Whisper/Google. Domain code depends on the interface.

---

## 4. Database: proposed vs current (do not migrate in this phase)

**Proposed (example only — do not apply yet):**

- `recordings` — audio asset metadata (`encounter_id` → current `consultations(id)` until rename)
- `transcripts` — text from a recording (multiple attempts allowed)
- `transcription_jobs` — async queue when workers exist

**CURRENT table `consultation_media`:**

- Columns: `consultation_id`, `storage_path`, `file_name`, `media_type` (`image` \| `video` only)
- Used by `MediaUpload` / `MediaGallery` for clinical photos/video
- Storage bucket: `consultation-media`
- **Cannot store audio without a migration** (check constraint excludes audio)

**Recommendation (when Phase 4 implements storage):** **Do not overload `consultation_media` for voice.** Add a dedicated `recordings` (and later `transcripts`) table via a **forward** migration after live-schema reconcile. Image/video media stay as they are.

Audio path example: `encounter-audio/{encounterId}/{recordingId}.webm`

---

## 5. Inspection of the current implementation

### 5.1 Who owns MediaRecorder?

`src/features/voice/hooks/useAudioRecorder.ts` (not `src/hooks/` — that path is stale).

The hook owns: `getUserMedia`, `MediaRecorder`, 1s timeslices, elapsed clock, **and** HTTP transcription.

### 5.2 Chunks

`chunksRef` accumulates every `dataavailable` Blob. Every send builds `new Blob(chunksRef.current)` — the **full file so far**, because only the first WebM chunk has EBML headers.

### 5.3 Repeated full upload — **removed in slice A (2026-09-13)**

Previously `chunkIntervalMs` default **15_000**. That interval is gone. Transcription runs **once** after `stop()`.

Documented in the hook itself: send complete blob each time; **replace** transcript (do not append).

This is **quadratic upload**: 15s, then 30s, then 45s, … of the same audio. Not streaming.

### 5.4 API

`POST /api/voice/transcribe` (alias `POST /api/transcribe`).

- Reads `audio`, `language_code`, `patient_id`
- `guardAiConsent(patientId, 'ai_processing')` — consent **is** checked when `patientId` is a string
- Hard-codes Sarvam `https://api.sarvam.ai/speech-to-text`, model `saaras:v3`, mode `translate`
- Returns `{ transcript, language_code }`. HTTP error returns `{ error }`
- **Does not persist** audio or transcript to Storage or Postgres
- **Not linked** to an encounter id (consultation may not exist yet; wizard creates consultation later)

### 5.5 Where transcripts are saved

**React state only** (`transcript` in the hook, consumed by `ConsultationWizard`). Lost on refresh. Not a `transcripts` table.

### 5.6 Empty vs failed

| Event | Behavior |
|---|---|
| HTTP error / network | `onError`; transcript unchanged |
| HTTP 200, `transcript: ""` | Ignored (`if (full)`); looks like silence |
| Blob &lt; 500 bytes | Silent skip, no error |
| Extraction Groq failure | `{ detected: [] }` with a discarded `error` field — **unsafe** |

Wizard extract effect: `data.detected ?? []` — ignores extraction failure.

### 5.7 Consent

- UI: privacy notice before record step
- Transcribe: `ai_processing` (Sarvam, India)
- Extract: `cross_border_ai` (Groq)
- Local auth bypass in `middleware.ts` can make consent/auth gates **appear** to fail or be skipped depending on preview vs real env

### 5.8 Encounter link / storage

Voice audio is **not** stored. `consultation_media` is images/video after a consultation exists. Duplicate transcription is **likely** (overlapping interval + stop; overlapping in-flight `sendAccumulated` has no mutex).

### 5.9 Wizard mixing

`ConsultationWizard` still: records, shows transcript, auto-extracts all regions, runs Gemini analysis, meds/safety, saves consultation. Target: wizard composes feature components; it does not own STT HTTP.

---

## 6. Line-by-line verdict on `useAudioRecorder.ts`

**Keep (good):**

- Language list as data
- MIME negotiation + stripping codec suffix for Sarvam
- Timeslice 1s so WebM can be concatenated with headers in chunk 0
- Mic denial message
- Releasing tracks on stop
- Final send after `onstop` so last timeslice is included
- `patientId` ref for consent gate

**Incorrectly mixed (must split in Phase 4):**

- `sendAccumulated` / `fetch('/api/voice/transcribe')` — not recorder responsibility
- `isTranscribing` and `transcript` state — transcription, not microphone
- `setInterval(..., 15000)` growing-blob upload
- `onChunkTranscribed` implying chunks when payload is always the full file
- `console.log` of blob size (noise; avoid PHI-adjacent debug in production)

**Remain in a browser recorder module:**

- `start` / `stop` / `pause`/`resume` (pause not implemented today)
- Permission, stream, MediaRecorder, local Blob, duration, recorder errors

**Move:**

- Upload → recording service + storage
- STT HTTP → transcription service + provider
- Transcript string in UI → from transcript repository / API, or explicit session state after batch complete

**Rewrite approach (Phase 4, after this freeze):**

1. `audio-recorder.ts`: `start/pause/resume/stop(): Promise<Blob>` — no fetch
2. Hook or UI: recording state only
3. On stop: upload + transcribe once (batch)
4. Tests: mock `MediaRecorder` / getUserMedia; mock STT provider; never call real Sarvam in unit tests

---

## 7. Implementation order (Phase 4) — do not start until this freeze is reviewed

1. Browser recorder abstraction only (mic → Blob)
2. Upload separately (Blob → Storage + metadata)
3. Transcription separately (stored audio → provider → transcript)
4. Extraction remains in `questionnaire/` (transcript → validated structure)

No model bake-off until the pipeline is correct, tested, and measured.

---

## 8. Security notes for later implementation

- Storage policies must be tighter than “any authenticated user” (current media bucket).
- Upload authorization must bind recording to the doctor’s encounter/patient.
- Do not log full transcripts in debug logger in production.
- Service role must not be used for STT.
- Idempotency: one recording id → at most one in-flight job; retries are explicit job rows.
