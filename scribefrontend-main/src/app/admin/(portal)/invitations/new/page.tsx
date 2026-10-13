import { createServiceClient } from '@/lib/db/supabase/service'
import InviteForm from './InviteForm'

export default async function NewInvitationPage() {
  const supabase = createServiceClient()

  // Fetch all clinics to populate the dropdown
  const { data: clinics } = await supabase
    .from('clinics')
    .select('id, name')
    .eq('status', 'active')
    .order('name')

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Invite User</h1>
      <InviteForm clinics={clinics || []} />
    </div>
  )
}
