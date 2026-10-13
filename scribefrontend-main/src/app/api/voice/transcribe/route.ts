/**
 * POST /api/voice/transcribe
 *
 * Server-side speech-to-text endpoint.
 * Audio is received, transcribed via the configured STT provider (default: Sarvam),
 * and the transcript returned to the doctor UI.
 *
 * Audio data policy:
 * - Audio blob is received and immediately processed
 * - Audio is NOT stored permanently
 * - Raw transcript is NOT stored permanently
 * - Only the processing event is audited (no PHI in audit log)
 *
 * Security:
 * - Doctor must be authenticated
 * - Clinic context resolved server-side
 * - Consultation verified to belong to the clinic
 * - Clinical documentation consent verified
 * - API keys never returned in responses
 *
 * State management:
 * - On success: consultation moves to PROCESSING state
 *   (caller proceeds to /api/ai/extract-clinical)
 * - On failure: consultation moves to TRANSCRIPTION_FAILED
 *   (doctor can retry)
 */

import { NextResponse } from 'next/server'
import { getSpeechToTextProvider } from '@/lib/ai/registry'
import { getAuthorizedClinicContext, verifyConsultationAccess } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'
import { hasActiveConsent } from '@/features/consent/services/consent'
import { logAudit } from '@/lib/security/audit'
import { isValidStateTransition } from '@/lib/clinical/consultation-state'
import {
  documentFromPlainText,
  flattenTranscriptDocument,
  parseTranscriptDocument,
  romanizeDocument,
  serializeTranscriptDocument,
  type TranscriptDocument,
} from '@/lib/transcript/document'
import { GEMINI_NO_DIARIZATION } from '@/lib/transcript/diarization'

export const maxDuration = 120

const MAX_AUDIO_BYTES = 50 * 1024 * 1024 // 50 MB hard limit

export async function POST(req: Request) {
  let clinicId = ''
  let userId = ''
  let consultationId = ''

  try {
    const ctx = await getAuthorizedClinicContext()
    clinicId = ctx.clinicId
    userId = ctx.userId

    const form = await req.formData()
    const audio = form.get('audio')
    const languageCode = typeof form.get('language_code') === 'string'
      ? String(form.get('language_code'))
      : undefined
    consultationId = typeof form.get('consultation_id') === 'string'
      ? String(form.get('consultation_id'))
      : ''

    if (!(audio instanceof Blob) || audio.size === 0) {
      return NextResponse.json(
        { success: false, error: { code: 'audio_missing', message: 'Audio is required' } },
        { status: 400 },
      )
    }

    if (audio.size > MAX_AUDIO_BYTES) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'audio_too_large',
            message: `Audio exceeds ${MAX_AUDIO_BYTES / 1024 / 1024}MB limit. Please chunk the recording.`,
          },
        },
        { status: 413 },
      )
    }

    if (!consultationId) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'consultation_required',
            message: 'Consultation ID is required before transcription',
          },
        },
        { status: 400 },
      )
    }

    // Server-side authorization
    const consultation = await verifyConsultationAccess(clinicId, consultationId)

    // Verify recording consent (clinical_documentation)
    const supabase = await createClient()
    const hasConsent = await hasActiveConsent(supabase, consultation.patient_id, 'clinical_documentation')
    if (!hasConsent) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'consent_required',
            message: 'Recording consent is required before transcription. Please obtain consent.',
          },
        },
        { status: 403 },
      )
    }

    // Validate consultation is in a state that allows transcription
    const validStates = ['CREATED', 'CONSENT_PENDING', 'CONSENT_GRANTED', 'RECORDING', 'TRANSCRIPTION_FAILED', 'AI_PROCESSING_FAILED', 'DOCTOR_REVIEW', 'CLINICAL_ENTRY']
    if (!validStates.includes(consultation.status)) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'invalid_state',
            message: `Consultation is in state ${consultation.status} and cannot be transcribed now.`,
          },
          currentState: consultation.status,
        },
        { status: 409 },
      )
    }

    // Move to RECORDING state if not already
    if (consultation.status !== 'RECORDING') {
      if (isValidStateTransition(consultation.status, 'RECORDING')) {
        await supabase
          .from('consultations')
          .update({ status: 'RECORDING' })
          .eq('id', consultationId)
          .eq('clinic_id', clinicId)
      }
    }

    // Convert audio to base64 for provider
    const buffer = Buffer.from(await audio.arrayBuffer())
    const base64 = buffer.toString('base64')
    const mimeType = (audio.type || 'audio/webm').split(';')[0].trim() || 'audio/webm'

    let document: TranscriptDocument | null = null
    let providerUsed = 'sarvam'
    let modelUsed = ''

    // 1. Primary: Transcribe via configured provider (Sarvam batch diarization + translit)
    try {
      const provider = getSpeechToTextProvider()
      const transcriptionResult = await provider.transcribe({ base64, mimeType, languageCode })
      providerUsed = transcriptionResult.provider
      modelUsed = transcriptionResult.model
      document = transcriptionResult.transcriptDocument
        ? parseTranscriptDocument(transcriptionResult.transcriptDocument)
        : null
      if (!document) {
        document = documentFromPlainText(transcriptionResult.text || '', {
          diarizationAvailable: Boolean(transcriptionResult.diarizationAvailable),
          diarizationLimitation: transcriptionResult.diarizationLimitation,
          languageCode: transcriptionResult.languageCode || languageCode,
        })
        if (transcriptionResult.segments?.length) {
          document = romanizeDocument({
            ...document,
            diarizationAvailable: Boolean(transcriptionResult.diarizationAvailable),
            diarizationLimitation: transcriptionResult.diarizationLimitation,
            segments: transcriptionResult.segments,
          })
        }
      }
    } catch (primaryErr) {
      console.warn('[voice/transcribe] Primary STT provider failed, attempting Gemini fallback:', primaryErr)
    }

    // 2. Fallback: If primary failed or returned empty text, transcribe via Gemini STT
    if (!document?.segments.length) {
      try {
        const { transcribeAudioWithGemini } = await import('@/lib/ai/gemini-stt')
        const geminiResult = await transcribeAudioWithGemini({ base64, mimeType, languageCode })
        if (geminiResult.text?.trim()) {
          document = romanizeDocument(
            documentFromPlainText(geminiResult.text.trim(), {
              diarizationAvailable: false,
              diarizationLimitation: GEMINI_NO_DIARIZATION,
              languageCode,
            }),
          )
          providerUsed = 'gemini'
          modelUsed = geminiResult.model
        }
      } catch (geminiErr) {
        console.warn('[voice/transcribe] Gemini STT fallback error:', geminiErr)
      }
    }

    const text = document ? flattenTranscriptDocument(document) : ''

    if (!document || !text) {
      // Move to TRANSCRIPTION_FAILED — doctor can retry or proceed manually
      await supabase
        .from('consultations')
        .update({ status: 'TRANSCRIPTION_FAILED' })
        .eq('id', consultationId)
        .eq('clinic_id', clinicId)

      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'empty_transcript',
            message: 'No audible speech detected. Please speak clearly into your microphone and retry, or continue to document manually.',
          },
          state: 'TRANSCRIPTION_FAILED',
          retry_allowed: true,
        },
        { status: 422 },
      )
    }

    // Move consultation to PROCESSING state (ready for AI extraction)
    if (isValidStateTransition(consultation.status, 'PROCESSING') || consultation.status === 'RECORDING') {
      await supabase
        .from('consultations')
        .update({ status: 'PROCESSING' })
        .eq('id', consultationId)
        .eq('clinic_id', clinicId)
    }

    // Audit the transcription event (no PHI in metadata)
    await logAudit(supabase, userId, {
      action: 'ai_process',
      resourceType: 'consultation',
      resourceId: consultationId,
      patientId: consultation.patient_id,
      metadata: {
        route: 'voice/transcribe',
        provider: providerUsed,
        model: modelUsed,
        status: 'completed',
        // NOTE: transcript text is NOT logged
      },
    })

    const stored = serializeTranscriptDocument(document)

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
      state: 'PROCESSING',
      provider: providerUsed,
    })
  } catch (err) {
    console.error('[voice/transcribe] Unhandled transcription error:', err)
    const message = err instanceof Error ? err.message : 'Transcription failed'

    // Categorize error for meaningful client response
    const isSarvamAuth = message.includes('SARVAM_AUTH_FAILED')
    const isSarvamConfig = message.includes('SARVAM_NOT_CONFIGURED') || message.includes('GEMINI_API_KEY')
    const isSarvamTimeout = message.includes('SARVAM_TIMEOUT')
    const isSarvamRateLimit = message.includes('SARVAM_RATE_LIMIT')
    const isAuthError =
      message.startsWith('Unauthorized') ||
      message.startsWith('Forbidden') ||
      message.includes('not found')

    // Move consultation to TRANSCRIPTION_FAILED if we know the consultationId
    if (consultationId && clinicId && !isAuthError) {
      try {
        const supabase = await createClient()
        await supabase
          .from('consultations')
          .update({ status: 'TRANSCRIPTION_FAILED' })
          .eq('id', consultationId)
          .eq('clinic_id', clinicId)
      } catch {
        // Best-effort state update
      }
    }

    let userMessage: string
    let code: string

    if (isSarvamConfig) {
      code = 'stt_not_configured'
      userMessage = 'Speech-to-text is not configured. Please contact your administrator.'
    } else if (isSarvamAuth) {
      code = 'stt_auth_failed'
      userMessage = 'Speech-to-text authentication failed. Please contact your administrator.'
    } else if (isSarvamTimeout) {
      code = 'stt_timeout'
      userMessage = 'Transcription timed out. Please retry with a shorter recording.'
    } else if (isSarvamRateLimit) {
      code = 'stt_rate_limit'
      userMessage = 'Transcription service is busy. Please wait a moment and retry.'
    } else if (isAuthError) {
      code = 'unauthorized'
      userMessage = message
    } else {
      code = 'transcription_failed'
      userMessage = 'Recording could not be processed. Your consultation is still open. Please retry.'
    }

    const status = isAuthError ? 403 : isSarvamConfig ? 503 : 500

    return NextResponse.json(
      {
        success: false,
        error: { code, message: userMessage },
        state: consultationId ? 'TRANSCRIPTION_FAILED' : undefined,
        retry_allowed: !isAuthError && !isSarvamConfig && !isSarvamAuth,
      },
      { status },
    )
  }
}
