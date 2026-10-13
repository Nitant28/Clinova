import { getAuthorizedClinicContext } from '@/lib/security/auth'
import NewPatientForm from '@/features/patients/components/NewPatientForm'

export const dynamic = 'force-dynamic'

export default async function NewPatientPage() {
  const ctx = await getAuthorizedClinicContext()

  return (
    <div className="page">
      <h1 className="mb-1 page-title">Add patient</h1>
      <p className="page-subtitle mb-6">Create a clinic record before or during a consultation.</p>
      <NewPatientForm doctorId={ctx.userId} clinicId={ctx.clinicId} />
    </div>
  )
}
