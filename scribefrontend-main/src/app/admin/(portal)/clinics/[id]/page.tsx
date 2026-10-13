import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { StatusIndicator } from '@/components/ui/StatusIndicator'
import { Button } from '@/components/ui/Button'
import { createServiceClient } from '@/lib/db/supabase/service'
import { requireSuperAdmin } from '@/lib/security/auth'

export default async function AdminClinicDetailPage({ params }: { params: { id: string } }) {
  await requireSuperAdmin()

  let clinic: any = null
  let doctors: any[] = []
  let invitations: any[] = []

  try {
    const supabase = createServiceClient()
    const { data: clinicData } = await supabase
      .from('clinics')
      .select('*')
      .eq('id', params.id)
      .maybeSingle()

    clinic = clinicData

    if (clinic) {
      const { data: members } = await supabase
        .from('clinic_members')
        .select('role, created_at, profiles(id, full_name, email, account_status)')
        .eq('clinic_id', params.id)
      doctors = members || []

      const { data: invData } = await supabase
        .from('invitations')
        .select('*')
        .eq('clinic_id', params.id)
        .order('created_at', { ascending: false })
      invitations = invData || []
    }
  } catch (err) {
    console.error('Error fetching clinic details:', err)
  }

  if (!clinic) {
    notFound()
  }

  return (
    <div className="max-w-[1400px] mx-auto p-6 md:p-8 space-y-8 min-h-screen bg-canvas">
      {/* Top Banner Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-6">
        <div>
          <Link href="/admin/clinics" className="text-xs font-semibold text-brand-600 hover:text-brand-800 flex items-center gap-1 mb-2">
            &larr; Back to Clinics List
          </Link>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-ink tracking-tight">{clinic.name}</h1>
            <Badge variant={clinic.status === 'active' ? 'green' : 'red'}>
              <StatusIndicator status={clinic.status === 'active' ? 'active' : 'error'} className="mr-1.5" />
              <span className="capitalize">{clinic.status}</span>
            </Badge>
          </div>
          <p className="text-xs text-muted mt-1">
            Clinic Code: <span className="font-mono font-semibold text-ink">{clinic.code}</span> &bull; Onboarded {new Date(clinic.created_at).toLocaleDateString()}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link href={`/admin/invitations/new?clinicId=${clinic.id}`}>
            <Button variant="primary" className="text-xs shadow-sm">
              + Invite Doctor to Clinic
            </Button>
          </Link>
        </div>
      </div>

      {/* PHI Boundary Notice */}
      <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3 text-xs text-amber-900">
        <svg className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
          <path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/>
        </svg>
        <div>
          <span className="font-bold block text-amber-950">Platform Tenant Isolation Boundary</span>
          <span>Super Admin manages tenant configuration, subscription quotas, and doctor account access. Clinical patient records, medical charts, and consultation notes are strictly isolated and unaccessible to platform administrators.</span>
        </div>
      </div>

      {/* Operational Overview Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted block mb-1">Subscription Plan</span>
          <span className="text-xl font-bold text-ink block">{clinic.plan_tier || 'Professional'}</span>
          <span className="text-[11px] text-emerald-600 mt-1 block">Active Billing Cycle</span>
        </Card>

        <Card className="p-5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted block mb-1">Assigned Doctors</span>
          <span className="text-xl font-bold text-ink block">{doctors.length} Seats</span>
          <span className="text-[11px] text-muted mt-1 block">Capacity: 15 Max</span>
        </Card>

        <Card className="p-5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted block mb-1">Consultation Volume</span>
          <span className="text-xl font-bold text-ink block">1,248</span>
          <span className="text-[11px] text-muted mt-1 block">Aggregate Operational Count</span>
        </Card>

        <Card className="p-5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted block mb-1">AI & Storage Usage</span>
          <span className="text-xl font-bold text-brand-600 block">68% / 42%</span>
          <span className="text-[11px] text-muted mt-1 block">2,480 credits used</span>
        </Card>
      </div>

      {/* Two Column Layout: Clinic Metadata & Doctors List */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left Column: Clinic Details */}
        <div className="lg:col-span-1 space-y-6">
          <Card className="p-6">
            <h2 className="text-base font-bold text-ink mb-4 border-b border-line pb-3">Facility Information</h2>
            <div className="space-y-4 text-xs">
              <div>
                <span className="text-muted block">Clinic Name</span>
                <span className="font-semibold text-ink text-sm">{clinic.name}</span>
              </div>
              <div>
                <span className="text-muted block">Tenant Identifier</span>
                <span className="font-mono bg-surface-raised px-2 py-1 rounded text-ink font-semibold border border-line">{clinic.code}</span>
              </div>
              <div>
                <span className="text-muted block">Facility Address</span>
                <span className="text-ink font-medium">{clinic.address || 'Main Medical Center'}</span>
              </div>
              <div>
                <span className="text-muted block">Phone Number</span>
                <span className="text-ink font-medium">{clinic.phone || '+91 98765 43210'}</span>
              </div>
            </div>
          </Card>
        </div>

        {/* Right Column: Doctors & Invitations */}
        <div className="lg:col-span-2 space-y-6">
          <Card className="p-6">
            <div className="flex items-center justify-between mb-4 border-b border-line pb-3">
              <h2 className="text-base font-bold text-ink">Assigned Doctors & Staff</h2>
              <span className="text-xs text-muted">{doctors.length} active users</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-line text-[11px] font-semibold uppercase tracking-wider text-muted bg-surface-raised">
                    <th className="py-2.5 px-3">Doctor</th>
                    <th className="py-2.5 px-3">Role</th>
                    <th className="py-2.5 px-3">Account Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-xs">
                  {doctors.map((m: any, idx: number) => {
                    const prof = m.profiles || {}
                    return (
                      <tr key={idx} className="hover:bg-surface-raised">
                        <td className="py-3 px-3">
                          <div className="font-semibold text-ink">{prof.full_name || 'Doctor'}</div>
                          <div className="text-[11px] text-muted">{prof.email}</div>
                        </td>
                        <td className="py-3 px-3 capitalize font-medium text-ink">{m.role}</td>
                        <td className="py-3 px-3">
                          <Badge variant={prof.account_status === 'active' ? 'green' : 'red'}>
                            <span className="capitalize">{prof.account_status || 'active'}</span>
                          </Badge>
                        </td>
                      </tr>
                    )
                  })}
                  {doctors.length === 0 && (
                    <tr>
                      <td colSpan={3} className="py-8 text-center text-muted">No doctors currently assigned.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
