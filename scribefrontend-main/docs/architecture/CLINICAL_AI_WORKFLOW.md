# Clinical AI workflow — audio → transcript → questions → clinician-signed record

Status: implemented 2026-10-21 (Phase 18). Canonical companions: `VOICE_AND_STT_ARCHITECTURE.md`, `FINAL_ARCHITECTURE.md`.

```
Browser mic ──(32 kbps Opus, ≤4.2 MB)──► POST /api/voice/transcribe
   │                                      ├─ clinic context + consultation ownership
   │                                      ├─ CONSULTATION_RECORDING consent (server-side)
   │                                      ├─ Sarvam saaras:v4  Batch(translit+diarization) → REST(translit)   [100 s budget]
   │                                      ├─ optional Gemini fallback: opt-in + cross-border consent, labelled
   │                                      └─ transcript_text saved on the DRAFT consultation (audio never stored)
   ▼
History step ─► POST /api/ai/extract-history {region, consultationId, source}
   │             ├─ reads the SERVER transcript (or intake text when source=intake)
   │             ├─ prompt lists symptom ids + allowed option strings; provider responseSchema
   │             ├─ validate() against the region schema; groundDetected(): evidence must be a verbatim quote
   │             └─ doctor ticks/unticks/edits in HistoryReview → "verified" history (client state, saved as history_text)
   ▼
Follow-up step ─► POST /api/consultations/:id/follow-up {region, verified}
   │               ├─ inputs = server transcript + verified history + intake text (labelled patient-reported)
   │               │           + doctor answers so far
   │               ├─ input_hash unchanged → return stored questions (no model call)
   │               ├─ model: stated facts (grounded) · gaps (fixed vocabulary) · ≤6 questions
   │               ├─ validation drops ungrounded facts, malformed/duplicate questions, re-asks of answered ones
   │               └─ merge: answered items kept forever; unanswered replaced; optimistic concurrency on updated_at
   │  PUT {questionId, answer} → answer_source='doctor', answered_by, answered_at  → refresh recalculates gaps
   ▼
Diagnosis & Rx ─► DiagnosisPicker: clinic quick-picks (ICD-validated) or ICD-10-CM 2022 search
   │               diagnosis_source ∈ {clinic_quick_pick, icd10cm_2022}, diagnosis_status ∈ {working, confirmed}
   │             PrescriptionEditor: medicine catalogue (no dosing data) → clinician enters dose/route/frequency;
   │               optional dose SUGGESTION only from an approved rule (none shipped) → "Use suggestion" click
   ▼
Review & sign ─► deterministic draft note (generateNoteText) from confirmed entries only, sections labelled
                 (patient-reported intake / confirmed history / doctor-recorded follow-up answers / exam / dx / Rx)
                 + optional AI visit summary (labelled AI draft; 'structured' when AI unavailable)
                 doctor edits → ticks "I have reviewed" → PATCH status=COMPLETED
                   ├─ requires diagnosis + note; compare-and-swap on status; idempotent repeat
                   ├─ transcript_text cleared; finalized_by/at set; audit event (no clinical text)
                   └─ DB trigger (014) rejects any later UPDATE of a COMPLETED consultation
```

## Provenance rules

| Information | Origin label in UI/note | Can become a confirmed fact? |
| --- | --- | --- |
| Intake form text | "Patient's own words (intake)" / "PATIENT-REPORTED" | Only if the doctor ticks it in history |
| Transcript | Speaker labels only when Sarvam diarization returns them; roles never guessed | Raw record (deleted at signing) |
| AI-detected history | "AI from transcript" chip + verbatim quote | Only when the doctor keeps it ticked |
| Follow-up questions | "AI-suggested question" | Questions only — never facts |
| Follow-up answers | "Doctor-recorded answer" | Yes (doctor-entered) |
| Missing information | Selects default to "Not stated"; note says "Not documented" | Never treated as negative |
| Diagnosis | quick-pick / ICD search + working/confirmed | Doctor choice only; AI never writes it |
| Dose | clinician, or `rule:<id>` after explicit "Use suggestion" | Signed by doctor |

## Failure behaviour

| Failure | User sees | State |
| --- | --- | --- |
| No recording consent | "Patient consent to record…" + record-consent prompt | unchanged |
| Sarvam timeout / 5xx | specific message + **Retry transcription** (same audio, kept in memory) | `TRANSCRIPTION_FAILED` |
| Sarvam credentials | "contact your administrator", no retry, no fallback | `TRANSCRIPTION_FAILED` |
| Empty speech | "No speech was detected…" | `TRANSCRIPTION_FAILED` |
| > 4.2 MB | refused in the browser before upload | unchanged |
| No transcript at follow-up | "No usable transcript… document manually" — no questions generated | unchanged |
| AI timeout/unavailable | truthful 503/504 message, manual path continues; stored questions kept | unchanged |

## Performance budget (measured 2026-10-21, synthetic input)

Sarvam REST 0.4–0.6 s · Sarvam Batch+diarization 4.9–7.0 s · extraction 3.7 s · follow-ups 3.1–3.9 s · old default model 99.8 s (removed).

## Retention

Audio: never stored. Transcript: on the draft consultation only; nulled at signing. Follow-up Q&A: kept with the signed record (doctor-answered). Audit logs: route/provider/model/timings/counts — never transcript, answers or diagnosis text.
