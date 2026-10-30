import { NextResponse } from 'next/server'
import { completeJsonDetailed, LlmError } from '@/lib/ai/json-llm'
import { guardAiConsent } from '@/lib/security/api-consent-guard'
import { getAuthorizedClinicContext, verifyConsultationAccess } from '@/lib/security/auth'
import { logAudit } from '@/lib/security/audit'
import { analysisTextFromStoredTranscript } from '@/lib/transcript/document'
import {
  REPORT_DRAFT_RESPONSE_SCHEMA,
  REPORT_DRAFT_SYSTEM_PROMPT,
  buildReportDraftPrompt,
  groundReportDraft,
  splitIntakeList,
} from '@/features/report/extraction'

export const maxDuration = 60
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const MAX_SOURCE_CHARS = 40_000

/**
 * POST /api/consultations/:id/report/draft
 * Files the saved transcript under the SOP report headings. Returns a draft for the doctor to review;
 * nothing is written here. Requires the patient's AI-processing consent.
 */
export async function POST(_req: Request, { params }: { params: { id: string } }) {
  let patientId: string
  try {
    const ctx = await getAuthorizedClinicContext()
    patientId = (await verifyConsultationAccess(ctx.clinicId, params.id)).patient_id
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unauthorized'
    return NextResponse.json({ error: message.startsWith('Unauthorized') ? 'Unauthorized' : 'Consultation not found' }, { status: message.startsWith('Unauthorized') ? 401 : 403 })
  }

  const guard = await guardAiConsent(patientId, 'ai_processing', { consultationId: params.id })
  if (guard.ok === false) return guard.response
  const consultation = guard.consultation!

  if (consultation.status === 'COMPLETED') {
    return NextResponse.json({ error: 'This consultation is already signed.', code: 'locked' }, { status: 409 })
  }

  let transcript = consultation.transcript_text ? analysisTextFromStoredTranscript(consultation.transcript_text).trim() : ''
  if (!transcript) {
    return NextResponse.json({ error: 'No transcript is saved for this consultation yet.', code: 'no_source_text' }, { status: 422 })
  }
  if (transcript.length > MAX_SOURCE_CHARS) transcript = transcript.slice(0, MAX_SOURCE_CHARS)

  // This visit's "I am suffering from" (set when the consultation started), else the patient's check-in.
  const intake = {
    complaint: consultation.chief_complaint || guard.patient.chief_complaint,
    medications: guard.patient.reported_medications ?? null,
    allergies: guard.patient.known_allergies ?? null,
  }
  // Check-in items seed only the first draft; on a re-draft the client keeps the ones already in the report.
  const seedFromCheckIn = !consultation.report

  try {
    const completion = await completeJsonDetailed(REPORT_DRAFT_SYSTEM_PROMPT, buildReportDraftPrompt(transcript, intake), {
      responseSchema: REPORT_DRAFT_RESPONSE_SCHEMA,
      // Usually ~3 s; a slow provider gets 25 s per model and a second model still fits in the budget.
      deadlineMs: 55_000,
      attemptTimeoutMs: 25_000,
      temperature: 0,
    })
    const { report, dropped } = groundReportDraft(completion.data, transcript, {
      complaints: seedFromCheckIn ? splitIntakeList(intake.complaint) : [],
      medications: seedFromCheckIn ? splitIntakeList(intake.medications) : [],
    })
    report.draft = { status: 'ai', model: completion.model, at: new Date().toISOString() }

    await logAudit(guard.supabase, guard.userId, {
      action: 'ai_process',
      resourceType: 'consultation',
      resourceId: consultation.id,
      patientId: guard.patient.id,
      metadata: { route: 'report-draft', provider: completion.provider, model: completion.model, ms: completion.ms, dropped_ungrounded: dropped },
    })

    return NextResponse.json({ report, dropped_ungrounded: dropped, provider: completion.provider, model: completion.model, needs_doctor_review: true })
  } catch (err) {
    const code = err instanceof LlmError ? err.code : 'llm_unavailable'
    const message =
      code === 'llm_timeout'
        ? 'Drafting the report timed out. Retry, or fill the report in yourself.'
        : code === 'llm_not_configured'
          ? 'AI drafting is not configured. Fill the report in yourself.'
          : 'AI drafting is unavailable right now. Retry, or fill the report in yourself.'
    return NextResponse.json({ error: message, code }, { status: code === 'llm_timeout' ? 504 : 503 })
  }
}
