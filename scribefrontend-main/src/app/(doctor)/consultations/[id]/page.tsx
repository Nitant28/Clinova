import { notFound } from 'next/navigation'
import { getAuthorizedClinicContext, verifyConsultationAccess, verifyPatientAccess } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'
import { formatQueueToken } from '@/lib/db/intake'
import ConsultationWorkspace from '@/features/encounters/components/ConsultationWorkspace'

export const dynamic = 'force-dynamic'

export default async function ConsultationDetailPage({
  params,
}: {
  params: { id: string }
}) {
  const ctx = await getAuthorizedClinicContext()

  let consultation
  try {
    consultation = await verifyConsultationAccess(ctx.clinicId, params.id)
  } catch {
    notFound()
  }

  // Everything else depends only on the consultation's patient id: one parallel, clinic-scoped round-trip.
  const supabase = await createClient()
  const [patientResult, { data: media }, { data: pastConsultations }] = await Promise.all([
    verifyPatientAccess(ctx.clinicId, consultation.patient_id).then(
      (patient) => ({ patient }),
      () => ({ patient: null }),
    ),
    supabase
      .from('patient_media')
      .select('id, file_name, mime_type, document_type, source, created_at')
      .eq('patient_id', consultation.patient_id)
      .eq('clinic_id', ctx.clinicId)
      .order('created_at', { ascending: false }),
    supabase
      .from('consultations')
      .select('id, consultation_date, diagnosis_name, diagnosis_code, status')
      .eq('patient_id', consultation.patient_id)
      .eq('clinic_id', ctx.clinicId)
      .neq('id', consultation.id)
      .order('consultation_date', { ascending: false })
      .limit(20),
  ])

  const patient = patientResult.patient
  if (!patient) notFound()

  return (
    <ConsultationWorkspace
      consultation={consultation}
      patient={patient}
      media={media ?? []}
      pastConsultations={pastConsultations ?? []}
      doctorName={ctx.userName || 'Doctor'}
      clinicName={ctx.clinicName || 'MediKiosk Clinic'}
      queueToken={formatQueueToken(patient.patient_number || 1)}
    />
  )
}
