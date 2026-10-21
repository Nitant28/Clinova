import { createServiceClient } from '@/lib/db/supabase/service'
import { requireSuperAdmin } from '@/lib/security/auth'
import type { Invitation } from './InvitationsTable'
import { InvitationsView } from './InvitationsView'

export const dynamic = 'force-dynamic'

export default async function AdminInvitationsPage() {
  await requireSuperAdmin()
  const supabase = createServiceClient()
  const { data: invitations } = await supabase
    .from('invitations')
    .select('id, email, role, status, expires_at, created_at, clinics(name)')
    .order('created_at', { ascending: false })
    .limit(200)
  return <InvitationsView invitations={(invitations ?? []) as unknown as Invitation[]} />
}
