import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { StatusIndicator } from '@/components/ui/StatusIndicator'
import { createServiceClient } from '@/lib/db/supabase/service'
import Link from 'next/link'
import DoctorsTable from './DoctorsTable'

export default async function AdminDoctorsPage() {
  let members: any[] = []
  let pendingInvitations: any[] = []

  try {
    const supabase = createServiceClient()

    // 1. Fetch active clinic members
    const { data: membersData, error: membersError } = await supabase
      .from('clinic_members')
      .select('role, created_at, profiles(id, full_name, email, account_status, platform_role), clinics(id, name)')
      .order('created_at', { ascending: false })

    if (membersError) {
      console.error('Error fetching members:', membersError)
    } else {
      members = membersData || []
    }

    // 2. Fetch pending invitations
    const { data: invData, error: invError } = await supabase
      .from('invitations')
      .select('id, email, role, status, created_at, expires_at, clinics(id, name)')
      .eq('status', 'pending')
      .order('created_at', { ascending: false })

    if (invError) {
      console.error('Error fetching pending invitations:', invError)
    } else {
      pendingInvitations = invData || []
    }
  } catch (err) {
    console.error('Failed to query doctors:', err)
  }

  const totalDoctors = members.length + pendingInvitations.length

  return (
    <div className="page space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="page-title">Doctors & Clinical Staff</h1>
          <p className="page-subtitle">
            {totalDoctors} healthcare professionals on the platform ({members.length} active, {pendingInvitations.length} awaiting activation).
          </p>
        </div>
        <Link
          href="/admin/invitations/new"
          className="btn-primary text-xs sm:text-sm inline-flex items-center gap-2 shadow-sm"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          Invite Doctor
        </Link>
      </div>

      {/* Stats Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4 bg-white border border-line">
          <div className="text-xs text-muted font-medium">Total Doctors Tracked</div>
          <div className="text-2xl font-bold text-ink mt-1">{totalDoctors}</div>
          <div className="text-[11px] text-muted mt-0.5">Across all registered clinic tenants</div>
        </Card>
        <Card className="p-4 bg-white border border-line">
          <div className="text-xs text-muted font-medium">Active & Working</div>
          <div className="text-2xl font-bold text-emerald-600 mt-1">{members.length}</div>
          <div className="text-[11px] text-muted mt-0.5">Accounts activated with password</div>
        </Card>
        <Card className="p-4 bg-white border border-line">
          <div className="text-xs text-muted font-medium">Pending Activation</div>
          <div className="text-2xl font-bold text-amber-600 mt-1">{pendingInvitations.length}</div>
          <div className="text-[11px] text-muted mt-0.5">Invited doctors awaiting signup</div>
        </Card>
      </div>

      {/* Table */}
      <Card className="overflow-hidden border border-line p-0">
        <DoctorsTable members={members} pendingInvitations={pendingInvitations} />
      </Card>
    </div>
  )
}
