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

  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name')
    .eq('id', ctx.userId)
    .maybeSingle()

  let prefillPatient = null
  let intakeMedia: Array<{ id: string; file_name: string | null; mime_type: string | null; storage_path: string }> = []
  if (searchParams.patient_id) {
    const { data } = await supabase
      .from('patients')
      .select('*')
      .eq('id', searchParams.patient_id)
      .eq('clinic_id', ctx.clinicId)
      .maybeSingle()
    prefillPatient = data
    if (data?.id) {
      const { data: media } = await supabase
        .from('patient_media')
        .select('id, file_name, mime_type, storage_path')
        .eq('patient_id', data.id)
        .eq('clinic_id', ctx.clinicId)
        .order('created_at', { ascending: false })
      intakeMedia = media ?? []
    }
  }

  return (
    <ConsultationWizard
      doctorId={ctx.userId}
      doctorName={profile?.full_name ?? 'Doctor'}
      clinicId={ctx.clinicId}
      prefillPatient={prefillPatient}
      intakeMedia={intakeMedia}
    />
  )
}
