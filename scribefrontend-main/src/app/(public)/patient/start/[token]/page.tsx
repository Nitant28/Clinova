import PatientIntakeForm from './PatientIntakeForm'
import { IntakeFrame, IntakeLinkInvalid } from './IntakeFrame'
import { resolveIntakeToken } from '@/lib/db/intake'

export default async function PatientStartPage({ params }: { params: { token: string } }) {
  const resolved = await resolveIntakeToken(params.token)
  if (!resolved) return <IntakeLinkInvalid />

  const clinicName = resolved.clinic?.name || 'MediKiosk Clinic'
  return (
    <IntakeFrame clinicName={clinicName}>
      <PatientIntakeForm token={params.token} clinicName={clinicName} />
    </IntakeFrame>
  )
}
