import { notFound } from 'next/navigation'
import { getAuthorizedClinicContext, verifyConsultationAccess } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'
import ConsultationWizard from '@/features/encounters/components/ConsultationWizard'
import { loadPatientContext, loadRegistrationNumber } from '@/features/encounters/server/consultation-context'
import { ReportView } from '@/features/report/components/ReportView'
import { loadRecordView } from '@/features/report/server/record-view'

export const dynamic = 'force-dynamic'

/** A signed consultation opens as its report; an unsigned one continues where the doctor left off. */
export default async function ConsultationDetailPage({ params }: { params: { id: string } }) {
  const ctx = await getAuthorizedClinicContext()

  let consultation
  try {
    consultation = await verifyConsultationAccess(ctx.clinicId, params.id)
  } catch {
    notFound()
  }

  const supabase = await createClient()

  if (consultation.status === 'COMPLETED') {
    const view = await loadRecordView(supabase, ctx, consultation.patient_id, consultation.id)
    if (!view) notFound()
    return (
      <ReportView
        report={view.report}
        meta={view.meta}
        reportText={view.reportText}
        patient={{ id: view.patient.id, phone: view.patient.phone, email: view.patient.email }}
        checkIn={{ complaint: view.patient.chief_complaint, medications: view.patient.reported_medications, allergies: view.patient.known_allergies }}
        media={view.media}
        visits={view.visits}
        backHref="/consultations"
        backLabel="All consultations"
      />
    )
  }

  const [context, registrationNumber] = await Promise.all([
    loadPatientContext(supabase, ctx.clinicId, consultation.patient_id),
    loadRegistrationNumber(supabase, ctx.userId),
  ])
  if (!context) notFound()

  return (
    <ConsultationWizard
      doctor={{ userId: ctx.userId, name: ctx.userName || 'Doctor', registrationNumber }}
      clinicName={ctx.clinicName || 'Clinic'}
      patient={context.patient}
      media={context.media}
      consentTypes={context.consentTypes}
      consultation={{
        id: consultation.id,
        status: consultation.status,
        transcript_text: consultation.transcript_text,
        report: consultation.report ?? null,
        consultation_date: consultation.consultation_date,
        chief_complaint: consultation.chief_complaint,
      }}
    />
  )
}
