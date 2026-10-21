/**
 * POST /api/voice/transcribe
 *
 * Server-side speech-to-text endpoint.
 * Audio is received, transcribed via the configured STT provider (default: Sarvam),
 * and the transcript returned to the doctor UI.
 *
 * Audio data policy:
 * - Audio blob is processed in memory and is NOT stored.
 * - The transcript is saved on the draft consultation (transcript_text) so that the
 *   follow-up question generator reads the server copy, never a client-supplied one.
 *   It is cleared when the consultation is finalized (PATCH status=COMPLETED).
 * - Only the processing event is audited (no transcript text, no audio).
 *
 * Security:
 * - Doctor must be authenticated; clinic context resolved server-side
 * - Consultation verified to belong to the clinic
 * - Explicit CONSULTATION_RECORDING consent required (intake data-collection consent is not enough)
 * - Gemini backup (diarized) runs only after a Sarvam failure, only with the patient's cross-border AI
 *   consent (it sends audio outside India), and can be disabled with AI_STT_FALLBACK=off
 *
 * Outcomes are distinguished for the UI: provider failure, timeout, rate limit, empty speech,
 * rejected audio, and success. Provider failure is never reported as "no speech".
 */

import { NextResponse } from 'next/server'
import { getSpeechToTextProvider } from '@/lib/ai/registry'
import { networkCause } from '@/lib/ai/providers/sarvam/batch-stt'
import { getAuthorizedClinicContext, verifyConsultationAccess } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'
import { hasActiveConsent, hasActiveConsentType } from '@/features/consent/services/consent'
import { logAudit } from '@/lib/security/audit'
import { isValidStateTransition } from '@/lib/clinical/consultation-state'
import {
  documentFromPlainText,
  emptyTranscriptDocument,
  flattenTranscriptDocument,
  parseTranscriptDocument,
  romanizeDocument,
  serializeTranscriptDocument,
  type TranscriptDocument,
} from '@/lib/transcript/document'
import { GEMINI_NO_DIARIZATION } from '@/lib/transcript/diarization'
import { MAX_TRANSCRIBE_AUDIO_BYTES, classifySttError, sttFallbackProvider } from '@/lib/ai/stt-policy'

export const maxDuration = 120
export const dynamic = 'force-dynamic'

const TRANSCRIBABLE_STATES = [
  'CREATED',
  'CONSENT_PENDING',
  'CONSENT_GRANTED',
  'RECORDING',
  'PROCESSING',
  'TRANSCRIPTION_FAILED',
  'AI_PROCESSING_FAILED',
  'AI_REVIEW',
  'DOCTOR_REVIEW',
  'CLINICAL_ENTRY',
]

function failure(status: number, code: string, message: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ success: false, error: { code, message }, ...extra }, { status })
}

export async function POST(req: Request) {
  // Everything (Sarvam, then any backup) must finish inside maxDuration with room to save the result.
  const requestDeadline = Date.now() + (maxDuration - 8) * 1_000
  let clinicId = ''
  let consultationId = ''
  let supabase: Awaited<ReturnType<typeof createClient>> | null = null

  async function markFailed() {
    if (!supabase || !consultationId || !clinicId) return
    try {
      await supabase
        .from('consultations')
        .update({ status: 'TRANSCRIPTION_FAILED' })
        .eq('id', consultationId)
        .eq('clinic_id', clinicId)
        .neq('status', 'COMPLETED')
    } catch {
      // best-effort state update
    }
  }

  let ctx
  try {
    ctx = await getAuthorizedClinicContext()
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unauthorized'
    return failure(message.startsWith('Forbidden') ? 403 : 401, 'unauthorized', message)
  }
  clinicId = ctx.clinicId

  let form: FormData
  try {
    form = await req.formData()
  } catch {
    return failure(400, 'invalid_request', 'Audio upload could not be read. Please retry.')
  }

  const audio = form.get('audio')
  const languageCode = typeof form.get('language_code') === 'string' ? String(form.get('language_code')) : undefined
  consultationId = typeof form.get('consultation_id') === 'string' ? String(form.get('consultation_id')) : ''

  if (!(audio instanceof Blob) || audio.size === 0) {
    return failure(400, 'audio_missing', 'No audio was received. Please record again.')
  }
  if (audio.size > MAX_TRANSCRIBE_AUDIO_BYTES) {
    return failure(
      413,
      'audio_too_large',
      `Recording is ${(audio.size / 1024 / 1024).toFixed(1)} MB; the limit is ${(MAX_TRANSCRIBE_AUDIO_BYTES / 1024 / 1024).toFixed(1)} MB. Record shorter segments.`,
    )
  }
  if (!consultationId) {
    return failure(400, 'consultation_required', 'Consultation ID is required before transcription')
  }

  let consultation
  try {
    consultation = await verifyConsultationAccess(clinicId, consultationId)
  } catch {
    return failure(403, 'unauthorized', 'Forbidden: Consultation not found in this clinic')
  }

  supabase = await createClient()

  if (!(await hasActiveConsentType(supabase, consultation.patient_id, 'CONSULTATION_RECORDING'))) {
    return failure(403, 'consent_required', 'Patient consent to record this consultation is required before transcription.')
  }

  if (!TRANSCRIBABLE_STATES.includes(consultation.status)) {
    return failure(409, 'invalid_state', `Consultation is ${consultation.status} and cannot be transcribed.`, {
      currentState: consultation.status,
    })
  }

  if (consultation.status !== 'RECORDING' && isValidStateTransition(consultation.status, 'RECORDING')) {
    await supabase.from('consultations').update({ status: 'RECORDING' }).eq('id', consultationId).eq('clinic_id', clinicId)
  }

  const buffer = Buffer.from(await audio.arrayBuffer())
  const base64 = buffer.toString('base64')
  const mimeType = (audio.type || 'audio/webm').split(';')[0].trim() || 'audio/webm'

  let document: TranscriptDocument | null = null
  let providerUsed = ''
  let modelUsed = ''
  let primaryErrorCode: string | null = null
  let fallbackUsed = false
  let fallbackNote: string | null = null

  // 1. Primary provider (Sarvam: Batch translit + diarization, REST translit fallback).
  try {
    const provider = getSpeechToTextProvider()
    providerUsed = provider.id
    const result = await provider.transcribe({ base64, mimeType, languageCode })
    providerUsed = result.provider
    modelUsed = result.model
    document = result.transcriptDocument ? parseTranscriptDocument(result.transcriptDocument) : null
    if (!document) {
      document = documentFromPlainText(result.text || '', {
        diarizationAvailable: Boolean(result.diarizationAvailable),
        diarizationLimitation: result.diarizationLimitation,
        languageCode: result.languageCode || languageCode,
      })
      if (result.segments?.length) {
        document = romanizeDocument({
          ...document,
          diarizationAvailable: Boolean(result.diarizationAvailable),
          diarizationLimitation: result.diarizationLimitation,
          segments: result.segments,
        })
      }
    }
  } catch (err) {
    primaryErrorCode = classifySttError(err).code
    // Error text can echo provider bodies; log only the classified code.
    console.warn(`[voice/transcribe] primary STT failed: ${primaryErrorCode} (${networkCause(err)})`)
  }

  // 2. Optional fallback only after a provider *failure*, never to second-guess an empty result,
  // and never for configuration/auth errors (those need an administrator, not another vendor).
  const fallback = sttFallbackProvider()
  const fallbackEligible =
    primaryErrorCode !== null && !['stt_not_configured', 'stt_auth_failed', 'audio_rejected'].includes(primaryErrorCode)
  if (fallback === 'gemini' && fallbackEligible && (await hasActiveConsent(supabase, consultation.patient_id, 'cross_border_ai'))) {
    try {
      const { transcribeWithGeminiDiarized, looksIncomplete } = await import('@/lib/ai/providers/gemini/diarized-stt')
      const { estimateAudioSeconds } = await import('@/lib/ai/providers/sarvam/stt')
      const geminiResult = await transcribeWithGeminiDiarized({
        base64,
        mimeType,
        languageCode,
        deadlineMs: Math.max(5_000, requestDeadline - Date.now()),
      })
      const reportedSeconds = Number(form.get('duration_seconds'))
      const durationSeconds = reportedSeconds > 0 ? reportedSeconds : estimateAudioSeconds(buffer.length, mimeType)
      if (looksIncomplete(geminiResult.segments, durationSeconds)) {
        // A transcript that stops early must never be saved as the consultation record.
        console.warn('[voice/transcribe] Gemini backup returned an incomplete transcript; rejected')
      } else if (geminiResult.segments.some((s) => s.text.trim())) {
        const labelled = geminiResult.segments.some((s) => s.speakerId != null)
        document = romanizeDocument(
          emptyTranscriptDocument({
            diarizationAvailable: labelled,
            diarizationLimitation: labelled ? undefined : GEMINI_NO_DIARIZATION,
            languageCode,
            segments: geminiResult.segments,
          }),
        )
        providerUsed = 'gemini'
        modelUsed = geminiResult.model
        fallbackUsed = true
        fallbackNote =
          'The primary speech service was unavailable, so this transcript came from the Gemini backup (speaker labels included). Review it before relying on it.'
      }
    } catch (err) {
      console.warn(`[voice/transcribe] fallback STT failed: ${classifySttError(err).code} (${networkCause(err)})`)
    }
  }

  const text = document ? flattenTranscriptDocument(document) : ''

  if (!document || !text.trim()) {
    await markFailed()
    if (primaryErrorCode && !fallbackUsed) {
      const classified = classifySttError(primaryErrorCode)
      return failure(classified.status, classified.code, classified.message, {
        state: 'TRANSCRIPTION_FAILED',
        retry_allowed: classified.retryable,
      })
    }
    return failure(422, 'empty_transcript', 'No speech was detected in the recording. Check the microphone and retry, or document manually.', {
      state: 'TRANSCRIPTION_FAILED',
      retry_allowed: true,
    })
  }

  const stored = serializeTranscriptDocument(document)

  // We moved to RECORDING above when the state machine allowed it; continue to PROCESSING from there.
  const effectiveStatus =
    consultation.status === 'RECORDING' || isValidStateTransition(consultation.status, 'RECORDING')
      ? 'RECORDING'
      : consultation.status
  const nextStatus = isValidStateTransition(effectiveStatus, 'PROCESSING') ? 'PROCESSING' : undefined

  const { error: saveError } = await supabase
    .from('consultations')
    .update({ transcript_text: stored, ...(nextStatus ? { status: nextStatus } : {}) })
    .eq('id', consultationId)
    .eq('clinic_id', clinicId)
    .neq('status', 'COMPLETED')

  if (saveError) {
    return failure(500, 'transcript_not_saved', 'Transcription succeeded but could not be saved to the consultation. Please retry.', {
      retry_allowed: true,
    })
  }

  await logAudit(supabase, ctx.userId, {
    action: 'ai_process',
    resourceType: 'consultation',
    resourceId: consultationId,
    patientId: consultation.patient_id,
    metadata: {
      route: 'voice/transcribe',
      provider: providerUsed,
      model: modelUsed,
      fallback_used: fallbackUsed,
      status: 'completed',
      bytes: audio.size,
    },
  })

  return NextResponse.json({
    success: true,
    data: {
      transcript: stored,
      display_transcript: text,
      segments: document.segments,
      diarization_available: document.diarizationAvailable,
      diarization_limitation: document.diarizationLimitation ?? null,
    },
    transcript: stored,
    display_transcript: text,
    segments: document.segments,
    diarization_available: document.diarizationAvailable,
    diarization_limitation: document.diarizationLimitation ?? null,
    language_code: document.languageCode || languageCode,
    consultation_id: consultationId,
    state: nextStatus ?? consultation.status,
    provider: providerUsed,
    model: modelUsed,
    fallback_used: fallbackUsed,
    fallback_note: fallbackNote,
  })
}
