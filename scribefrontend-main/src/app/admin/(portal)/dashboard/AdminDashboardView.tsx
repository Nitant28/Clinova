import Link from 'next/link'
import { Activity, ArrowRight, Building2, ChevronRight, FileClock, Plus, ShieldCheck, Stethoscope, UserPlus } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatCard } from '@/components/ui/StatCard'
import { StatusPill } from '@/components/ui/StatusPill'
import { EmptyState } from '@/components/ui/EmptyState'

export type AdminClinicRow = { id: string; name: string; code: string; status: string; phone: string | null; created_at: string }
export type AdminAuditRow = { id: string; action: string; resource_type: string; actor_role: string | null; created_at: string }

export type AdminDashboardData = {
  stats: { clinics: number; activeClinics: number; doctors: number; consultations: number; pendingInvites: number }
  clinics: AdminClinicRow[]
  logs: AdminAuditRow[]
}

function relativeTime(iso: string) {
  const diff = Date.now() - new Date(iso).getTime()
  const m = Math.round(diff / 60_000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m}m ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h}h ago`
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

export function AdminDashboardView({ stats, clinics, logs }: AdminDashboardData) {
  const suspended = stats.clinics - stats.activeClinics
  return (
    <div className="page">
      <PageHeader
        eyebrow="Platform administration"
        title="Platform overview"
        description="Clinics, clinicians and platform activity. Patient records are never visible here."
        actions={
          <>
            <Link href="/admin/invitations/new" className="btn-secondary">
              <UserPlus className="h-4 w-4" aria-hidden />
              Invite clinician
            </Link>
            <Link href="/admin/clinics/new" className="btn-primary">
              <Plus className="h-4 w-4" aria-hidden />
              New clinic
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Clinics"
          value={stats.clinics.toLocaleString('en-IN')}
          subtext={`${stats.activeClinics} active${suspended > 0 ? ` · ${suspended} suspended` : ''}`}
          icon={<Building2 className="h-[18px] w-[18px]" aria-hidden />}
          href="/admin/clinics"
        />
        <StatCard
          label="Clinicians"
          value={stats.doctors.toLocaleString('en-IN')}
          subtext="Doctor seats across all clinics"
          tone="green"
          icon={<Stethoscope className="h-[18px] w-[18px]" aria-hidden />}
          href="/admin/doctors"
        />
        <StatCard
          label="Pending invitations"
          value={stats.pendingInvites.toLocaleString('en-IN')}
          subtext="Awaiting activation"
          tone="amber"
          icon={<UserPlus className="h-[18px] w-[18px]" aria-hidden />}
          href="/admin/invitations"
        />
        <StatCard
          label="Consultations"
          value={stats.consultations.toLocaleString('en-IN')}
          subtext="All-time, across every clinic"
          tone="violet"
          icon={<Activity className="h-[18px] w-[18px]" aria-hidden />}
          href="/admin/usage"
        />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-3">
        <section className="card overflow-hidden xl:col-span-2">
          <div className="card-header items-center">
            <div>
              <h2 className="card-title">Recently added clinics</h2>
              <p className="card-subtitle">The newest tenants on the platform.</p>
            </div>
            <Link href="/admin/clinics" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700">
              All clinics
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </div>
          {clinics.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Clinic</th>
                    <th>Code</th>
                    <th>Status</th>
                    <th className="text-right">
                      <span className="sr-only">Open</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {clinics.map((clinic) => (
                    <tr key={clinic.id} className="group">
                      <td>
                        <Link href={`/admin/clinics/${clinic.id}`} className="flex items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-inset ring-brand-100">
                            <Building2 className="h-4 w-4" aria-hidden />
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate font-medium text-ink">{clinic.name}</span>
                            <span className="block text-xs text-muted">Added {new Date(clinic.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</span>
                          </span>
                        </Link>
                      </td>
                      <td>
                        <span className="kbd">{clinic.code}</span>
                      </td>
                      <td>
                        <StatusPill status={clinic.status === 'active' ? 'ACTIVE' : 'SUSPENDED'} label={clinic.status === 'active' ? 'Active' : 'Suspended'} />
                      </td>
                      <td className="text-right">
                        <Link
                          href={`/admin/clinics/${clinic.id}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-subtle transition group-hover:bg-brand-50 group-hover:text-brand-600"
                          aria-label={`Manage ${clinic.name}`}
                        >
                          <ChevronRight className="h-4 w-4" aria-hidden />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={<Building2 className="h-5 w-5" aria-hidden />}
              title="No clinics yet"
              description="Create the first clinic, then invite its clinicians."
              action={
                <Link href="/admin/clinics/new" className="btn-primary">
                  <Plus className="h-4 w-4" aria-hidden />
                  New clinic
                </Link>
              }
            />
          )}
        </section>

        <div className="space-y-6">
          <section className="card">
            <div className="card-header items-center">
              <div>
                <h2 className="card-title">Recent activity</h2>
                <p className="card-subtitle">Administrative audit events.</p>
              </div>
              <Link href="/admin/audit-logs" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700">
                Audit trail
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
            {logs.length ? (
              <ol className="relative space-y-0 px-5 py-4 sm:px-6">
                {logs.map((log, i) => (
                  <li key={log.id} className="relative flex gap-3 pb-4 last:pb-0">
                    {i < logs.length - 1 && <span className="absolute left-[11px] top-6 h-[calc(100%-12px)] w-px bg-line" aria-hidden />}
                    <span className="relative mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600 ring-4 ring-white">
                      <FileClock className="h-3.5 w-3.5" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium capitalize text-ink">
                        {log.action.replace(/_/g, ' ')} <span className="font-normal text-muted">· {log.resource_type.replace(/_/g, ' ')}</span>
                      </p>
                      <p className="text-xs text-muted">
                        {log.actor_role ? log.actor_role.replace(/_/g, ' ') : 'system'} · {relativeTime(log.created_at)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <EmptyState compact icon={<FileClock className="h-5 w-5" aria-hidden />} title="No activity yet" description="Administrative events appear here." />
            )}
          </section>

          <section className="relative overflow-hidden rounded-2xl bg-brand-gradient p-5 text-white shadow-brand-glow">
            <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-white/10 blur-2xl" aria-hidden />
            <ShieldCheck className="h-6 w-6 text-brand-100" aria-hidden />
            <p className="mt-3 font-display text-base font-semibold">Tenant isolation is enforced</p>
            <p className="mt-1 text-sm leading-relaxed text-brand-50/85">
              Administrators manage clinics and access only. Patient charts, transcripts and notes stay inside each clinic.
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}
