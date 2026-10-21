import { getAuthorizedClinicContext } from '@/lib/security/auth'
import NewPatientForm from '@/features/patients/components/NewPatientForm'
import { PageHeader } from '@/components/ui/PageHeader'

export const dynamic = 'force-dynamic'

export default async function NewPatientPage() {
  const ctx = await getAuthorizedClinicContext()

  return (
    <div className="page-narrow">
      <PageHeader
        breadcrumbs={[{ label: 'Patients', href: '/patients' }, { label: 'Register patient' }]}
        title="Register a patient"
        description="For walk-ins. Patients can also self-register with your clinic's intake link."
      />
      <NewPatientForm doctorId={ctx.userId} clinicId={ctx.clinicId} />
    </div>
  )
}
