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
  const supabase = await createClient()

  let consultation
  try {
    consultation = await verifyConsultationAccess(ctx.clinicId, params.id)
  } catch {
    notFound()
  }

  let patient
  try {
    patient = await verifyPatientAccess(ctx.clinicId, consultation.patient_id)
  } catch {
    notFound()
  }

  // Doctor profile
  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name')
    .eq('id', ctx.userId)
    .maybeSingle()

  // Clinic
  const { data: clinic } = await supabase
    .from('clinics')
    .select('name')
    .eq('id', ctx.clinicId)
    .maybeSingle()

  // Patient media
  const { data: media } = await supabase
    .from('patient_media')
    .select('id, file_name, mime_type, document_type, source, created_at')
    .eq('patient_id', patient.id)
    .eq('clinic_id', ctx.clinicId)
    .order('created_at', { ascending: false })

  // Past consultations for this patient
  const { data: pastConsultations } = await supabase
    .from('consultations')
    .select('id, consultation_date, diagnosis_name, diagnosis_code, status')
    .eq('patient_id', patient.id)
    .eq('clinic_id', ctx.clinicId)
    .neq('id', consultation.id)
    .order('consultation_date', { ascending: false })

  const queueToken = formatQueueToken(patient.patient_number || 1)

  return (
    <ConsultationWorkspace
      consultation={consultation}
      patient={patient}
      media={media ?? []}
      pastConsultations={pastConsultations ?? []}
      doctorName={profile?.full_name || 'Doctor'}
      clinicName={clinic?.name || 'MediKiosk Clinical Center'}
      queueToken={queueToken}
    />
  )
}
