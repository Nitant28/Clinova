import { createServiceClient } from '@/lib/db/supabase/service'
import { requireSuperAdmin } from '@/lib/security/auth'
import type { DoctorMember, PendingInvitation } from './DoctorsTable'
import { DoctorsView } from './DoctorsView'

export const dynamic = 'force-dynamic'

export default async function AdminDoctorsPage() {
  await requireSuperAdmin()
  const supabase = createServiceClient()

  const [membersResult, invitationsResult] = await Promise.all([
    supabase
      .from('clinic_members')
      // profiles(*) works before and after migration 017 adds registration_number.
      .select('role, created_at, profiles(*), clinics(id, name)')
      .order('created_at', { ascending: false }),
    supabase
      .from('invitations')
      .select('id, email, role, status, created_at, expires_at, clinics(id, name)')
      .eq('status', 'pending')
      .order('created_at', { ascending: false }),
  ])
  if (membersResult.error) console.error('Error fetching members:', membersResult.error.message)
  if (invitationsResult.error) console.error('Error fetching pending invitations:', invitationsResult.error.message)

  return (
    <DoctorsView
      members={(membersResult.data ?? []) as unknown as DoctorMember[]}
      pendingInvitations={(invitationsResult.data ?? []) as unknown as PendingInvitation[]}
    />
  )
}
