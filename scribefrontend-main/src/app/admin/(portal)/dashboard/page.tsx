import { createServiceClient } from '@/lib/db/supabase/service'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { StatusIndicator } from '@/components/ui/StatusIndicator'
import Link from 'next/link'
import { requireSuperAdmin } from '@/lib/security/auth'

export const dynamic = 'force-dynamic'

export default async function AdminDashboardPage() {
  await requireSuperAdmin()

  const supabase = createServiceClient()

  // 1. Real PostgreSQL metrics
  const [{ count: clinicsCount }, { count: activeClinicsCount }, { count: doctorsCount }, { count: consultationsCount }, { count: pendingInvitesCount }] = await Promise.all([
    supabase.from('clinics').select('*', { count: 'exact', head: true }),
    supabase.from('clinics').select('*', { count: 'exact', head: true }).eq('status', 'active'),
    supabase.from('clinic_members').select('*', { count: 'exact', head: true }).eq('role', 'doctor'),
    supabase.from('consultations').select('*', { count: 'exact', head: true }),
    supabase.from('invitations').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
  ])

  // 2. Real Clinics
  const { data: realClinics } = await supabase
    .from('clinics')
    .select('id, name, code, status, phone, address, created_at')
    .order('created_at', { ascending: false })
    .limit(6)

  // 3. Real Recent Audit Logs (Platform events only — No PHI)
  const { data: recentLogs } = await supabase
    .from('audit_logs')
    .select('id, action, resource_type, actor_role, created_at, metadata')
    .order('created_at', { ascending: false })
    .limit(6)

  const stats = [
    {
      label: 'Total Clinics',
      value: String(clinicsCount ?? 0),
      subtext: `${activeClinicsCount ?? 0} active, ${(clinicsCount ?? 0) - (activeClinicsCount ?? 0)} suspended`,
      icon: (
        <svg className="w-5 h-5 text-brand-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
          <rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/>
          <rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/>
        </svg>
      ),
    },
    {
      label: 'Registered Doctors',
      value: String(doctorsCount ?? 0),
      subtext: 'Across active clinic tenants',
      icon: (
        <svg className="w-5 h-5 text-brand-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>
          <path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>
        </svg>
      ),
    },
    {
      label: 'Pending Invitations',
      value: String(pendingInvitesCount ?? 0),
      subtext: 'Doctor invites awaiting activation',
      icon: (
        <svg className="w-5 h-5 text-brand-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
        </svg>
      ),
    },
    {
      label: 'Consultation Volume',
      value: String(consultationsCount ?? 0),
      subtext: 'Aggregate encounters across all clinics',
      icon: (
        <svg className="w-5 h-5 text-brand-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
          <path d="M22 12h-4l-3 9L9 3l-3 9H2"/>
        </svg>
      ),
    },
  ]

  return (
    <div className="max-w-[1600px] mx-auto p-6 md:p-8 space-y-8 min-h-screen bg-canvas pb-12">
      {/* Top Banner Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-6">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-700 bg-brand-50 px-3 py-1 rounded-md border border-brand-200">
              Super Admin Control Center
            </span>
          </div>
          <h1 className="text-2xl font-bold text-ink tracking-tight">Platform Overview</h1>
          <p className="text-sm text-muted">
            Manage clinics, doctors, and monitor platform health. <span className="font-semibold text-rose-600">Strictly isolated from patient PHI.</span>
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/admin/clinics/new"
            className="btn-primary text-sm shadow-sm flex items-center gap-2"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
              <path d="M12 5v14M5 12h14"/>
            </svg>
            Create Clinic
          </Link>
          <Link
            href="/admin/invitations/new"
            className="btn-secondary text-sm flex items-center gap-2"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>
              <path d="M19 8v6M22 11h-6"/>
            </svg>
            Invite Doctor
          </Link>
        </div>
      </div>

      {/* Aggregate Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {stats.map((stat) => (
          <Card key={stat.label} className="p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-muted uppercase tracking-wider">{stat.label}</span>
                <div className="p-2 bg-brand-50 rounded-lg">{stat.icon}</div>
              </div>
              <div className="text-3xl font-extrabold text-ink tracking-tight mb-1">{stat.value}</div>
            </div>
            <p className="text-xs text-muted font-medium pt-2 border-t border-line/60 mt-3">{stat.subtext}</p>
          </Card>
        ))}
      </div>

      {/* Main Grid: Real Clinics + Real Audit Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Registered Clinics (2/3 width) */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-ink">Registered Clinics</h2>
            <Link href="/admin/clinics" className="text-xs font-semibold text-brand-600 hover:text-brand-800">
              View All Clinics &rarr;
            </Link>
          </div>

          <Card className="overflow-hidden">
            {realClinics && realClinics.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-surface-raised border-b border-line text-xs font-semibold text-muted uppercase tracking-wider">
                    <tr>
                      <th className="px-5 py-3">Clinic Name</th>
                      <th className="px-5 py-3">Code</th>
                      <th className="px-5 py-3">Phone</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {realClinics.map((clinic) => (
                      <tr key={clinic.id} className="hover:bg-brand-50/30 transition-colors">
                        <td className="px-5 py-4 font-medium text-ink">{clinic.name}</td>
                        <td className="px-5 py-4 font-mono text-xs text-brand-700">{clinic.code}</td>
                        <td className="px-5 py-4 text-xs text-muted">{clinic.phone || '—'}</td>
                        <td className="px-5 py-4">
                          <StatusIndicator status={clinic.status === 'active' ? 'active' : 'inactive'} />
                        </td>
                        <td className="px-5 py-4 text-right">
                          <Link
                            href={`/admin/clinics/${clinic.id}`}
                            className="text-xs font-semibold text-brand-600 hover:underline"
                          >
                            Manage &rarr;
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-8 text-center text-muted">
                <p className="text-sm font-medium">No clinics registered in the database yet.</p>
                <Link href="/admin/clinics/new" className="text-xs text-brand-600 hover:underline mt-2 inline-block">
                  Click here to create the first clinic tenant.
                </Link>
              </div>
            )}
          </Card>
        </div>

        {/* Right Column: Real Audit Activity (1/3 width) */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-ink">Recent System Audit</h2>
            <Link href="/admin/audit" className="text-xs font-semibold text-brand-600 hover:text-brand-800">
              Audit Logs &rarr;
            </Link>
          </div>

          <Card className="p-5 divide-y divide-line">
            {recentLogs && recentLogs.length > 0 ? (
              recentLogs.map((log) => (
                <div key={log.id} className="py-3.5 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-semibold text-ink capitalize">{log.action.replace(/_/g, ' ')}</span>
                    <span className="text-[11px] text-muted">{new Date(log.created_at).toLocaleTimeString()}</span>
                  </div>
                  <div className="text-xs text-muted flex items-center justify-between">
                    <span className="font-mono text-[11px] text-slate-500">{log.resource_type}</span>
                    <Badge variant="gray" className="text-[10px] uppercase font-mono">
                      {log.actor_role}
                    </Badge>
                  </div>
                </div>
              ))
            ) : (
              <div className="p-6 text-center text-xs text-muted">
                No audit events logged yet. Platform administrative events will appear here.
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}
