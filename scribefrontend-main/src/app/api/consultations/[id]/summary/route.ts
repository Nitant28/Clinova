import { NextResponse } from 'next/server'
import { getAuthorizedClinicContext, verifyConsultationAccess } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'
import { completeJsonDetailed } from '@/lib/ai/json-llm'
import { logAudit } from '@/lib/security/audit'
import { hasActiveConsent } from '@/features/consent/services/consent'
import { formatPatientAge } from '@/lib/clinical/age'
import { missingRequired, parseReport, reportToText, type SopReport } from '@/features/report/sop'
import { buildTemplateSummary, cleanSummaryText, summaryBasis, type ConsultantSummary } from '@/features/report/summary'
import { groundedSummary } from '@/features/report/summary-grounding'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

const SYSTEM_PROMPT = `You write the consultant's summary of an outpatient (OPD) visit for the patient's medical history, from the structured report the treating doctor has reviewed.
Write 3 to 5 sentences of plain clinical English: who the patient is (age, sex), what they came with and for how long, relevant history and examination findings, the diagnosis (say whether provisional or final), and the plan (medicines by name, procedures, advice and follow-up).
Rules:
- Use ONLY facts in the report. Never add a diagnosis, medicine, dose, test, finding or advice that is not in it.
- Mention every diagnosis in the report.
- No headings, bullet points, markdown or patient name. Third person, past tense.
Return JSON: {"summary": "..."}`

/**
 * POST /api/consultations/:id/summary { report } — the consultant summary for the doctor's current report.
 * Always answers with a usable summary: the AI narrative when the report is complete, the patient consented
 * to AI processing and the text passes the grounding checks; otherwise the deterministic summary built from
 * the report. Nothing is written here — the report (with its summary) is saved by the normal autosave.
 */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  let consultation
  let ctx
  try {
    ctx = await getAuthorizedClinicContext()
    consultation = await verifyConsultationAccess(ctx.clinicId, params.id)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unauthorized'
    return NextResponse.json({ error: message.startsWith('Unauthorized') ? 'Unauthorized' : 'Consultation not found' }, { status: message.startsWith('Unauthorized') ? 401 : 403 })
  }
  if (consultation.status === 'COMPLETED') return NextResponse.json({ error: 'This consultation is already signed.', code: 'locked' }, { status: 409 })

  const body = (await req.json().catch(() => null)) as { report?: unknown } | null
  if (!body?.report || typeof body.report !== 'object') return NextResponse.json({ error: 'report is required' }, { status: 400 })
  if (JSON.stringify(body.report).length > 200_000) return NextResponse.json({ error: 'report is too large' }, { status: 400 })
  const report = { ...parseReport(body.report), consultant_summary: null }

  const supabase = await createClient()
  const { data: patient } = await supabase
    .from('patients')
    .select('age, date_of_birth, gender, chief_complaint')
    .eq('id', consultation.patient_id)
    .eq('clinic_id', ctx.clinicId)
    .maybeSingle()
  const who = { ageLabel: patient ? formatPatientAge(patient) : null, gender: patient?.gender ?? null }
  const fallback = (reason: string) => NextResponse.json({ summary: buildTemplateSummary(report, who), fallback: reason })

  if (missingRequired(report).length) return fallback('report_incomplete')
  const consented = await hasActiveConsent(supabase, consultation.patient_id, 'ai_processing').catch(() => false)
  if (!consented) return fallback('no_ai_consent')

  try {
    const reportText = reportToText(report, {
      patientName: 'the patient',
      patientAge: who.ageLabel,
      gender: who.gender,
      clinicName: ctx.clinicName || 'Clinic',
      doctorName: ctx.userName || 'Doctor',
      date: new Date(consultation.consultation_date || Date.now()).toISOString().slice(0, 10),
    })
    const user = [
      'Report:',
      '"""',
      reportText,
      '"""',
      patient?.chief_complaint ? `At check-in the patient wrote "I am suffering from": ${patient.chief_complaint}` : '',
    ]
      .filter(Boolean)
      .join('\n')
    const completion = await completeJsonDetailed(SYSTEM_PROMPT, user, {
      responseSchema: { type: 'object', properties: { summary: { type: 'string' } }, required: ['summary'] },
      deadlineMs: 25_000,
      attemptTimeoutMs: 15_000,
      temperature: 0.2,
    })
    const raw = (completion.data as { summary?: unknown } | null)?.summary
    const text = typeof raw === 'string' ? cleanSummaryText(raw) : ''
    const grounded = text.length >= 40 && groundedSummary(text, report)

    await logAudit(supabase, ctx.userId, {
      action: 'ai_process',
      resourceType: 'consultation',
      resourceId: consultation.id,
      patientId: consultation.patient_id,
      metadata: { route: 'consultant-summary', provider: completion.provider, model: completion.model, ms: completion.ms, grounded },
    })
    if (!grounded) return fallback('ai_ungrounded')

    const summary: ConsultantSummary = { text, source: 'ai', basis: summaryBasis(report), generated_at: new Date().toISOString(), model: completion.model }
    return NextResponse.json({ summary })
  } catch {
    return fallback('ai_unavailable')
  }
}
