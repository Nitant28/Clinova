import { createServiceClient } from '@/lib/db/supabase/service'
import { requireSuperAdmin } from '@/lib/security/auth'
import { PageHeader } from '@/components/ui/PageHeader'
import InviteForm from './InviteForm'

export const dynamic = 'force-dynamic'

export default async function NewInvitationPage({ searchParams }: { searchParams: { clinicId?: string } }) {
  await requireSuperAdmin()
  const supabase = createServiceClient()
  const { data: clinics } = await supabase.from('clinics').select('id, name').eq('status', 'active').order('name')

  return (
    <div className="page-narrow">
      <PageHeader
        breadcrumbs={[{ label: 'Invitations', href: '/admin/invitations' }, { label: 'New invitation' }]}
        title="Invite a clinician"
        description="Create a single-use link that lets someone join a clinic and set their own password."
      />
      <InviteForm clinics={clinics ?? []} defaultClinicId={searchParams.clinicId ?? null} />
    </div>
  )
}
