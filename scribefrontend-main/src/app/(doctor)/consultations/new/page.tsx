import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'
import ConsultationWizard from '@/features/encounters/components/ConsultationWizard'

export const dynamic = 'force-dynamic'

export default async function NewConsultationPage({
  searchParams,
}: {
  searchParams: { patient_id?: string }
}) {
  const ctx = await getAuthorizedClinicContext()
  const supabase = await createClient()
  const patientId = searchParams.patient_id

  // Independent reads run in parallel; patient and media are both clinic-scoped (and RLS-filtered).
  const [patientResult, mediaResult] = await Promise.all([
    patientId
      ? supabase
          .from('patients')
          .select('id, full_name, age, date_of_birth, gender, phone, email, chief_complaint, known_allergies')
          .eq('id', patientId)
          .eq('clinic_id', ctx.clinicId)
          .is('erased_at', null)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    patientId
      ? supabase
          .from('patient_media')
          .select('id, file_name, mime_type, source, created_at')
          .eq('patient_id', patientId)
          .eq('clinic_id', ctx.clinicId)
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: [] }),
  ])

  const prefillPatient = patientResult.data ?? null

  return (
    <ConsultationWizard
      doctorId={ctx.userId}
      doctorName={ctx.userName ?? 'Doctor'}
      clinicId={ctx.clinicId}
      prefillPatient={prefillPatient}
      intakeMedia={prefillPatient ? mediaResult.data ?? [] : []}
    />
  )
}
