# ADR-003: Batch recording for STT v1

**Date:** 2026-09-13  
**Status:** Accepted

## CONTEXT

`useAudioRecorder` currently re-uploads the entire accumulated WebM every 15 seconds so Sarvam receives a header-complete file. That is not streaming.

## DECISION

v1: record locally until stop; upload **once**; transcribe **once**. Introduce a `SpeechToTextProvider` interface; keep Sarvam as one adapter. Do not choose the production STT vendor until Phase 12.

## ALTERNATIVES

- Keep growing-blob interval (rejected: quadratic cost, races, duplicate STT).
- True streaming now (rejected: provider session complexity before the rest of the product works).

## CONSEQUENCES

No live captions in v1. Phase 4 implements the split. `consultation_media` is not reused for audio without a dedicated recordings model.
