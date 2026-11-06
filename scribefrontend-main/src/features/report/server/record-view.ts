import type { SupabaseClient } from '@supabase/supabase-js'
import type { ClinicContext } from '@/lib/security/auth'
import { loadPatientContext, type WizardPatient } from '@/features/encounters/server/consultation-context'
import type { ClinicalMediaItem } from '@/features/documents/components/MediaGallery'
import { legacyReport, parseReport, type SopReport } from '../sop'
import type { SopDocumentMeta } from '../components/SopReportDocument'
import type { VisitLink } from '../components/ReportView'

export type RecordView = {
  patient: WizardPatient
  media: ClinicalMediaItem[]
  visits: VisitLink[]
  report: SopReport | null
  reportText: string | null
  meta: SopDocumentMeta
}

const VISIT_COLUMNS =
  'id, consultation_date, status, report, note_text, chief_complaint, history_text, examination_text, diagnosis_name, diagnosis_code, diagnosis_status, current_medications, ai_summary, doctor_id, finalized_by, finalized_at'

/**
 * Everything the patient record screen shows, in two parallel round-trips: patient + media + visits,
 * then the signing doctor's name and registration number.
 */
export async function loadRecordView(
  supabase: SupabaseClient,
  ctx: Pick<ClinicContext, 'clinicId' | 'userId' | 'userName' | 'clinicName'>,
  patientId: string,
  visitId?: string | null,
): Promise<RecordView | null> {
  const [context, { data: rows }] = await Promise.all([
    loadPatientContext(supabase, ctx.clinicId, patientId),
    supabase
      .from('consultations')
      .select(VISIT_COLUMNS)
      .eq('patient_id', patientId)
      .eq('clinic_id', ctx.clinicId)
      .neq('status', 'CANCELLED')
      .order('consultation_date', { ascending: false })
      .limit(100),
  ])
  if (!context) return null

  const visits = rows ?? []
  const selected = (visitId && visits.find((v) => v.id === visitId)) || visits[0] || null
  const signed = selected?.status === 'COMPLETED'
  const report = selected ? (selected.report ? parseReport(selected.report) : legacyReport(selected)) : null

  // Profiles are readable only by their owner (RLS), so another doctor's name must never be looked up and,
  // above all, never replaced by the viewer's: a signed report carries its signer, snapshotted at signing.
  const signerId = selected ? (signed ? selected.finalized_by || selected.doctor_id : selected.doctor_id) : null
  const viewerIsSigner = signerId === ctx.userId
  let doctorName: string | null = report?.signature?.doctor_name ?? (viewerIsSigner ? ctx.userName || null : null)
  let registrationNumber: string | null = report?.signature ? report.signature.registration_number : null
  if (viewerIsSigner && !report?.signature) {
    const { data: profile } = await supabase.from('profiles').select('full_name, registration_number').eq('id', ctx.userId).maybeSingle()
    doctorName = profile?.full_name || doctorName
    registrationNumber = profile?.registration_number ?? null
  }

  return {
    patient: context.patient,
    media: context.media,
    visits: visits.map((v) => ({
      id: v.id,
      date: v.consultation_date,
      diagnosis: v.diagnosis_name,
      signed: v.status === 'COMPLETED',
      current: v.id === selected?.id,
      // The visit's consultant summary, for the patient's medical history.
      summary: (v.report as { consultant_summary?: { text?: string } } | null)?.consultant_summary?.text || v.ai_summary || null,
    })),
    report,
    reportText: signed ? selected?.note_text ?? null : null,
    meta: {
      clinicName: ctx.clinicName || 'Clinic',
      department: `${ctx.clinicName || 'Clinic'} · OPD`,
      doctorName,
      registrationNumber,
      signed,
      signedAt: selected?.finalized_at ?? null,
      encounterAt: selected?.consultation_date ?? new Date().toISOString(),
      queueToken: context.patient.queue_token,
      patient: {
        name: context.patient.full_name,
        ageLabel: context.patient.age_label,
        gender: context.patient.gender,
        patientId: context.patient.patient_number !== null ? `#${context.patient.patient_number}` : null,
        phone: context.patient.phone,
        allergies: context.patient.known_allergies,
      },
    },
  }
}
