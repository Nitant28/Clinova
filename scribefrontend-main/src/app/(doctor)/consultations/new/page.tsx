import { notFound } from 'next/navigation'
import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'
import ConsultationWizard from '@/features/encounters/components/ConsultationWizard'
import { loadPatientContext, loadRegistrationNumber } from '@/features/encounters/server/consultation-context'

export const dynamic = 'force-dynamic'

export default async function NewConsultationPage({ searchParams }: { searchParams: { patient_id?: string } }) {
  const ctx = await getAuthorizedClinicContext()
  const supabase = await createClient()
  const patientId = searchParams.patient_id

  // Independent reads in one parallel round-trip; everything is clinic-scoped (and RLS-filtered).
  const [context, registrationNumber] = await Promise.all([
    patientId ? loadPatientContext(supabase, ctx.clinicId, patientId) : Promise.resolve(null),
    loadRegistrationNumber(supabase, ctx.userId),
  ])
  if (patientId && !context) notFound()

  return (
    <ConsultationWizard
      key={patientId ?? 'search'}
      doctor={{ userId: ctx.userId, name: ctx.userName || 'Doctor', registrationNumber }}
      clinicName={ctx.clinicName || 'Clinic'}
      patient={context?.patient ?? null}
      media={context?.media ?? []}
      consentTypes={context?.consentTypes ?? []}
    />
  )
}
