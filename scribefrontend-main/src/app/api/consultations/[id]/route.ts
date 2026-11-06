import { NextResponse } from 'next/server'
import { getAuthorizedClinicContext, verifyConsultationAccess } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'
import { isValidStateTransition } from '@/lib/clinical/consultation-state'
import { logAudit } from '@/lib/security/audit'
import { isAnatomicalRegion } from '@/features/questionnaire/schemas'
import { REQUIRED_LABELS, missingRequired, parseReport, reportColumns, reportToText, type SopReport } from '@/features/report/sop'
import { formatPatientAge } from '@/lib/clinical/age'
import { isMissingColumnError, SCHEMA_OUTDATED } from '@/lib/db/schema-errors'
import { evaluateReportSafety } from '@/features/medications/safety/server'
import { unresolvedHighAlerts } from '@/features/medications/safety/engine'
import { buildTemplateSummary, summaryIsCurrent } from '@/features/report/summary'
import type { ConsultationState } from '@/types/database'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const TEXT_FIELDS = [
  'chief_complaint',
  'history_text',
  'examination_text',
  'diagnosis_code',
  'diagnosis_name',
  'current_medications',
  'clinical_notes',
  'final_conclusion',
  'note_text',
  'transcript_text',
  'ai_summary',
  'professional_brief',
  'summary_provider',
  'diagnosis_source',
] as const

const MAX_TEXT = 60_000
const MAX_REPORT_JSON = 200_000
const DIAGNOSIS_SOURCES = ['icd10cm_2022', 'clinic_quick_pick']
const DIAGNOSIS_STATUSES = ['working', 'confirmed']

class PatchError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

function errorStatus(message: string) {
  if (message.startsWith('Unauthorized')) return 401
  if (message.startsWith('Forbidden') || message.includes('not found')) return 403
  return 500
}

export async function GET(
  _req: Request,
  { params }: { params: { id: string } },
) {
  try {
    const ctx = await getAuthorizedClinicContext()
    const consultation = await verifyConsultationAccess(ctx.clinicId, params.id)
    return NextResponse.json({ consultation })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not load consultation'
    return NextResponse.json({ error: message }, { status: errorStatus(message) })
  }
}

function buildPatch(body: Record<string, unknown>): Record<string, unknown> {
  const patch: Record<string, unknown> = {}
  for (const key of TEXT_FIELDS) {
    if (!(key in body)) continue
    const value = body[key]
    if (value === null || value === '') {
      patch[key] = null
    } else if (typeof value === 'string') {
      if (value.length > MAX_TEXT) throw new PatchError(`${key} is too long`, 400)
      patch[key] = value
    } else {
      throw new PatchError(`${key} must be text`, 400)
    }
  }
  if ('diagnosis_source' in patch && patch.diagnosis_source !== null && !DIAGNOSIS_SOURCES.includes(String(patch.diagnosis_source))) {
    throw new PatchError('diagnosis_source is not a recognised catalogue', 400)
  }
  if ('diagnosis_status' in body) {
    const value = body.diagnosis_status
    if (value !== null && !DIAGNOSIS_STATUSES.includes(String(value))) {
      throw new PatchError('diagnosis_status must be working or confirmed', 400)
    }
    patch.diagnosis_status = value
  }
  if ('region' in body) {
    if (body.region !== null && !isAnatomicalRegion(body.region)) throw new PatchError('region must be ear, nose, or throat', 400)
    patch.region = body.region
  }
  if ('report' in body) {
    if (!body.report || typeof body.report !== 'object' || Array.isArray(body.report)) throw new PatchError('report must be an object', 400)
    if (JSON.stringify(body.report).length > MAX_REPORT_JSON) throw new PatchError('report is too large', 400)
    // The report is the source of truth; the summary columns are derived from it, never sent separately.
    // The signature and the safety-check record are set only by the server when signing, never by the client.
    Object.assign(patch, reportColumns({ ...parseReport(body.report), signature: null, safety_check: null }))
  }
  return patch
}

export async function PATCH(
  req: Request,
  { params }: { params: { id: string } },
) {
  try {
    const ctx = await getAuthorizedClinicContext()
    const consultation = await verifyConsultationAccess(ctx.clinicId, params.id)
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    const patch = buildPatch(body)
    const requested = typeof body.status === 'string' ? (body.status as ConsultationState) : null

    // Finalized records are immutable. A repeated "finalize" (double click, retry after a dropped
    // response) is answered idempotently instead of erroring or overwriting the signed record.
    if (consultation.status === 'COMPLETED' || consultation.status === ('completed' as ConsultationState)) {
      if (requested === 'COMPLETED') {
        return NextResponse.json({ consultation, alreadyFinalized: true })
      }
      return NextResponse.json(
        { error: 'This consultation is finalized and can no longer be edited.', code: 'locked' },
        { status: 409 },
      )
    }

    if (requested && requested !== consultation.status) {
      if (!isValidStateTransition(consultation.status, requested)) {
        return NextResponse.json(
          { error: `Cannot move consultation from ${consultation.status} to ${requested}` },
          { status: 409 },
        )
      }
      patch.status = requested
    }

    const supabase = await createClient()

    if (patch.status === 'COMPLETED') {
      const report: SopReport | null = 'report' in patch ? (patch.report as SopReport) : consultation.report ? parseReport(consultation.report) : null
      if (!report) {
        return NextResponse.json(
          { error: 'Complete the consultation report before signing.', code: 'report_incomplete', missing: Object.keys(REQUIRED_LABELS) },
          { status: 422 },
        )
      }
      const [{ data: profile }, { data: patient }] = await Promise.all([
        // '*' so signing still works if the registration_number column is absent (number simply not printed).
        supabase.from('profiles').select('*').eq('id', ctx.userId).maybeSingle(),
        supabase
          .from('patients')
          .select('full_name, age, date_of_birth, gender, patient_number, known_allergies')
          .eq('id', consultation.patient_id)
          .eq('clinic_id', ctx.clinicId)
          .maybeSingle(),
      ])
      // Medication safety is re-checked here, on the server's copy of the patient, whatever the browser showed.
      const safety = await evaluateReportSafety(report, patient ?? null)
      const unresolved = unresolvedHighAlerts(safety.alerts, report.safety_overrides)
      const missing = missingRequired(report, unresolved.length)
      if (missing.length) {
        return NextResponse.json(
          {
            error: `Complete before signing: ${missing.map((m) => REQUIRED_LABELS[m]).join(', ')}.`,
            code: unresolved.length ? 'safety_override_required' : 'report_incomplete',
            missing,
            unresolved_alerts: unresolved.map((a) => ({ id: a.id, title: a.title })),
          },
          { status: 422 },
        )
      }
      const highTitles = new Map(safety.alerts.filter((a) => a.severity === 'HIGH').map((a) => [a.id, a.title]))
      // Every signed report carries a summary that matches it: the doctor's own text, or a current AI/auto
      // summary; anything missing or out of date is rebuilt from the final report.
      const who = { ageLabel: patient ? formatPatientAge(patient) : null, gender: patient?.gender ?? null }
      const consultantSummary = summaryIsCurrent(report) ? report.consultant_summary! : buildTemplateSummary(report, who)
      const signedReport: SopReport = {
        ...report,
        consultant_summary: consultantSummary,
        // Keep only justifications for alerts that still apply, titled from the server's own check.
        safety_overrides: report.safety_overrides
          .filter((o) => highTitles.has(o.alert_id))
          .map((o) => ({ ...o, title: highTitles.get(o.alert_id)! })),
        safety_check: {
          version: safety.version,
          checked_at: new Date().toISOString(),
          alerts: safety.alerts.map(({ id, severity, title }) => ({ id, severity, title })),
        },
        signature: { doctor_name: profile?.full_name || ctx.userName || 'Doctor', registration_number: profile?.registration_number?.trim() || null },
      }
      const note = reportToText(signedReport, {
        patientName: patient?.full_name ?? 'Patient',
        patientAge: patient ? formatPatientAge(patient) : null,
        gender: patient?.gender ?? null,
        patientId: patient?.patient_number != null ? `#${patient.patient_number}` : null,
        clinicName: ctx.clinicName || 'Clinic',
        doctorName: signedReport.signature!.doctor_name,
        registrationNumber: signedReport.signature!.registration_number,
        date: new Date(consultation.consultation_date || Date.now()).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }),
      })
      Object.assign(patch, reportColumns(signedReport))
      patch.note_text = note
      patch.clinical_notes = note
      patch.final_conclusion = report.diagnoses[0]?.name ?? null
      // Raw transcript is not retained once the doctor signs the record.
      patch.transcript_text = null
      patch.finalized_by = ctx.userId
      patch.finalized_at = new Date().toISOString()
    }

    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: 'No updatable fields provided' }, { status: 400 })
    }

    // Compare-and-swap on status: two concurrent requests cannot both move the state machine,
    // and an edit can never land on a record that was finalized a moment earlier.
    const { data, error } = await supabase
      .from('consultations')
      .update(patch)
      .eq('id', params.id)
      .eq('clinic_id', ctx.clinicId)
      .eq('status', consultation.status)
      .select('*')
      .maybeSingle()

    if (error) {
      if (isMissingColumnError(error)) return NextResponse.json(SCHEMA_OUTDATED, { status: 503 })
      return NextResponse.json({ error: 'Could not update consultation' }, { status: 500 })
    }
    if (!data) {
      const fresh = await verifyConsultationAccess(ctx.clinicId, params.id)
      if (fresh.status === 'COMPLETED' && patch.status === 'COMPLETED') {
        return NextResponse.json({ consultation: fresh, alreadyFinalized: true })
      }
      return NextResponse.json(
        { error: 'The consultation was changed elsewhere. Reload and try again.', code: 'conflict', consultation: fresh },
        { status: 409 },
      )
    }

    if (patch.status === 'COMPLETED') {
      await logAudit(supabase, ctx.userId, {
        action: 'update',
        resourceType: 'consultation',
        resourceId: params.id,
        patientId: consultation.patient_id,
        metadata: {
          event: 'consultation_finalized',
          diagnosis_source: data.diagnosis_source ?? null,
          diagnosis_status: data.diagnosis_status ?? null,
        },
      })
    }

    return NextResponse.json({ consultation: data })
  } catch (err) {
    if (err instanceof PatchError) {
      return NextResponse.json({ error: err.message }, { status: err.status })
    }
    const message = err instanceof Error ? err.message : 'Could not update consultation'
    const status = errorStatus(message)
    return NextResponse.json({ error: status === 500 ? 'Could not update consultation' : message }, { status })
  }
}
