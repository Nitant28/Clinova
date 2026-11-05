import { notFound } from 'next/navigation'
import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'
import ConsultationWizard from '@/features/encounters/components/ConsultationWizard'
import { loadPatientContext } from '@/features/encounters/server/consultation-context'

export const dynamic = 'force-dynamic'

export default async function NewConsultationPage({ searchParams }: { searchParams: { patient_id?: string } }) {
  const ctx = await getAuthorizedClinicContext()
  const supabase = await createClient()
  const patientId = searchParams.patient_id

  // Patient, media and consents in one parallel, clinic-scoped (and RLS-filtered) round-trip.
  const context = patientId ? await loadPatientContext(supabase, ctx.clinicId, patientId) : null
  if (patientId && !context) notFound()

  return (
    <ConsultationWizard
      key={patientId ?? 'search'}
      doctor={{ userId: ctx.userId, name: ctx.userName || 'Doctor' }}
      clinicName={ctx.clinicName || 'Clinic'}
      patient={context?.patient ?? null}
      media={context?.media ?? []}
      consentTypes={context?.consentTypes ?? []}
    />
  )
}
