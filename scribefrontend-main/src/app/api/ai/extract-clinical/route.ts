/**
 * POST /api/ai/extract-clinical
 *
 * Extracts structured clinical information from a consultation transcript.
 * This is the primary Gemini integration point for the AI pipeline.
 *
 * Security:
 * - Requires authenticated doctor
 * - Resolves clinic context server-side
 * - Verifies patient belongs to the clinic
 * - Verifies consultation belongs to the clinic
 * - Checks AI processing consent
 * - Validates consultation state before processing
 * - Prevents duplicate processing via state checks
 *
 * Data policy:
 * - Transcript is temporary processing data — NEVER persisted as-is
 * - AI output is marked as requiring doctor review
 * - Doctor must confirm before clinical record is written
 *
 * State transitions:
 * - Validates consultation is in PROCESSING state before extraction
 * - On success: moves to AI_REVIEW
 * - On failure: moves to AI_PROCESSING_FAILED
 */

import { NextRequest, NextResponse } from 'next/server'
import { getAuthorizedClinicContext, verifyPatientAccess, verifyConsultationAccess } from '@/lib/security/auth'
import { hasActiveConsent } from '@/features/consent/services/consent'
import { createClient } from '@/lib/db/supabase/server'
import { extractClinicalData } from '@/lib/ai/clinical-extraction'
import { logAudit } from '@/lib/security/audit'
import { isValidStateTransition } from '@/lib/clinical/consultation-state'

export async function POST(req: NextRequest) {
  let clinicId = ''
  let userId = ''

  try {
    const ctx = await getAuthorizedClinicContext()
    clinicId = ctx.clinicId
    userId = ctx.userId

    let body: {
      consultationId?: unknown
      patientId?: unknown
      transcript?: unknown
    }
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    const consultationId = typeof body.consultationId === 'string' ? body.consultationId.trim() : ''
    const patientId = typeof body.patientId === 'string' ? body.patientId.trim() : ''
    const transcript = typeof body.transcript === 'string' ? body.transcript.trim() : ''

    if (!consultationId) {
      return NextResponse.json({ error: 'consultationId is required' }, { status: 400 })
    }
    if (!patientId) {
      return NextResponse.json({ error: 'patientId is required' }, { status: 400 })
    }
    if (!transcript) {
      return NextResponse.json({ error: 'transcript is required' }, { status: 400 })
    }

    // Server-side authorization chain
    const patient = await verifyPatientAccess(clinicId, patientId)
    const consultation = await verifyConsultationAccess(clinicId, consultationId)

    // Verify patient matches consultation
    if (consultation.patient_id !== patientId) {
      return NextResponse.json(
        { error: 'Consultation does not belong to the specified patient' },
        { status: 403 },
      )
    }

    // Check AI processing consent
    const supabase = await createClient()
    const hasConsent = await hasActiveConsent(supabase, patientId, 'ai_processing')
    if (!hasConsent) {
      return NextResponse.json(
        { error: 'AI processing consent is required. Please obtain consent before proceeding.' },
        { status: 403 },
      )
    }

    // Validate state transition to PROCESSING
    const currentState = consultation.status
    if (!isValidStateTransition(currentState, 'PROCESSING') && currentState !== 'PROCESSING') {
      return NextResponse.json(
        {
          error: `Cannot process consultation in state ${currentState}. ` +
            `Valid states for processing: CONSENT_GRANTED, RECORDING, TRANSCRIPTION_FAILED, AI_PROCESSING_FAILED`,
          currentState,
        },
        { status: 409 },
      )
    }

    // Move to PROCESSING state (idempotent if already there)
    if (currentState !== 'PROCESSING') {
      await supabase
        .from('consultations')
        .update({ status: 'PROCESSING' })
        .eq('id', consultationId)
        .eq('clinic_id', clinicId)
    }

    // Prepare patient context for extraction (no PHI in logs)
    const patientContext = {
      age: patient.age,
      gender: patient.gender,
      chiefComplaint: patient.chief_complaint,
      symptomsDescription: patient.symptoms_description,
      symptomDuration: patient.symptom_duration,
      preferredLanguage: patient.preferred_language,
    }

    // Prepare existing clinical history (only if available)
    const existingHistory = (consultation.diagnosis_name || consultation.current_medications || consultation.clinical_notes)
      ? {
          diagnosis: consultation.diagnosis_name,
          medications: consultation.current_medications,
          notes: consultation.clinical_notes,
        }
      : undefined

    // Perform clinical extraction
    const result = await extractClinicalData({
      transcript,
      patientContext,
      existingHistory,
      consultationId,
    })

    if (result.status === 'failed' || result.status === 'invalid') {
      // Move consultation to AI_PROCESSING_FAILED
      await supabase
        .from('consultations')
        .update({ status: 'AI_PROCESSING_FAILED' })
        .eq('id', consultationId)
        .eq('clinic_id', clinicId)

      // Audit the failure (no PHI in metadata)
      await logAudit(supabase, userId, {
        action: 'ai_process',
        resourceType: 'consultation',
        resourceId: consultationId,
        patientId,
        metadata: {
          route: 'extract-clinical',
          provider: 'gemini',
          status: 'failed',
          errorCode: result.status === 'failed' ? result.errorCode : 'schema_invalid',
        },
      })

      return NextResponse.json(
        {
          error: result.message,
          state: 'AI_PROCESSING_FAILED',
          retry_allowed: true,
        },
        { status: 500 },
      )
    }

    // Move consultation to AI_REVIEW
    await supabase
      .from('consultations')
      .update({ status: 'AI_REVIEW' })
      .eq('id', consultationId)
      .eq('clinic_id', clinicId)

    // Audit the success (no PHI in metadata)
    await logAudit(supabase, userId, {
      action: 'ai_process',
      resourceType: 'consultation',
      resourceId: consultationId,
      patientId,
      metadata: {
        route: 'extract-clinical',
        provider: 'gemini',
        model: result.model,
        status: 'completed',
        schema_version: result.extraction.metadata.schema_version,
      },
    })

    // Return extraction for doctor review
    // NOTE: transcript is NOT returned — it is temporary processing data
    return NextResponse.json({
      success: true,
      extraction: result.extraction,
      state: 'AI_REVIEW',
      message: 'AI extraction complete. Doctor review required before saving.',
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Clinical extraction failed'
    const isAuthError =
      message.startsWith('Unauthorized') ||
      message.startsWith('Forbidden') ||
      message.includes('not found')
    const status = isAuthError ? 403 : 500

    return NextResponse.json(
      {
        error: isAuthError ? message : 'Clinical extraction failed. Consultation is still open.',
        retry_allowed: !isAuthError,
      },
      { status },
    )
  }
}
