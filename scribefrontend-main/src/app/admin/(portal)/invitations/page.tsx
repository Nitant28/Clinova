import Link from 'next/link'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { StatusIndicator } from '@/components/ui/StatusIndicator'
import { Button } from '@/components/ui/Button'
import { createServiceClient } from '@/lib/db/supabase/service'
import InvitationsTable from './InvitationsTable'

export default async function AdminInvitationsPage() {
  const supabase = createServiceClient()

  const { data: invitations } = await supabase
    .from('invitations')
    .select('*, clinics(name)')
    .order('created_at', { ascending: false })

  function daysUntilExpiry(expires_at: string) {
    const now = new Date()
    const exp = new Date(expires_at)
    const days = Math.ceil((exp.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
    return days
  }

  return (
    <div className="page">
      <div className="mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="page-title">Invitations</h1>
          <p className="page-subtitle">Create and manage invitations for doctors and staff.</p>
        </div>
        <Link href="/admin/invitations/new">
          <Button variant="primary">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" x2="12" y1="5" y2="19"/><line x1="5" x2="19" y1="12" y2="12"/>
            </svg>
            Create invitation
          </Button>
        </Link>
      </div>

      <Card className="overflow-hidden p-0">
        <InvitationsTable initialInvitations={(invitations ?? []) as any} />
      </Card>
    </div>
  )
}
