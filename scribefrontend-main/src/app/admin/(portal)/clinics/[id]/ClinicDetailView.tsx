import Link from 'next/link'
import { Activity, Building2, Gauge, Lock, MailPlus, MapPin, Phone, UserPlus, Users } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatCard } from '@/components/ui/StatCard'
import { StatusPill } from '@/components/ui/StatusPill'
import { EmptyState } from '@/components/ui/EmptyState'
import { Avatar } from '@/components/ui/Avatar'
import { QuotaBar } from '../ClinicsView'

export type ClinicDetail = {
  id: string
  name: string
  code: string
  status: string
  address: string | null
  phone: string | null
  plan_tier: string | null
  monthly_quota: number | null
  created_at: string
}

export type ClinicMemberRow = { key: string; name: string; email: string; role: string; accountStatus: string | null; joinedAt: string }
export type ClinicInviteRow = { id: string; email: string; role: string; status: string; expires_at: string }

export function ClinicDetailView({
  clinic,
  members,
  invitations,
  consultationsThisMonth,
  consultationsTotal,
}: {
  clinic: ClinicDetail
  members: ClinicMemberRow[]
  invitations: ClinicInviteRow[]
  consultationsThisMonth: number
  consultationsTotal: number
}) {
  const doctors = members.filter((m) => m.role === 'doctor').length
  const pending = invitations.filter((i) => i.status === 'pending')
  return (
    <div className="page">
      <PageHeader
        breadcrumbs={[{ label: 'Clinics', href: '/admin/clinics' }, { label: clinic.name }]}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {clinic.name}
            <StatusPill status={clinic.status === 'active' ? 'ACTIVE' : 'SUSPENDED'} label={clinic.status === 'active' ? 'Active' : 'Suspended'} />
          </span>
        }
        description={
          <>
            Code <span className="kbd">{clinic.code}</span> · Onboarded {new Date(clinic.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
          </>
        }
        actions={
          <Link href={`/admin/invitations/new?clinicId=${clinic.id}`} className="btn-primary">
            <UserPlus className="h-4 w-4" aria-hidden />
            Invite clinician
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Plan" value={clinic.plan_tier ? clinic.plan_tier.charAt(0).toUpperCase() + clinic.plan_tier.slice(1) : '—'} subtext="Sets this clinic’s quotas" icon={<Gauge className="h-[18px] w-[18px]" aria-hidden />} />
        <StatCard label="Clinicians" value={doctors} subtext={`${members.length} member${members.length === 1 ? '' : 's'} in total`} tone="green" icon={<Users className="h-[18px] w-[18px]" aria-hidden />} />
        <StatCard
          label="Consultations this month"
          value={consultationsThisMonth.toLocaleString('en-IN')}
          subtext={clinic.monthly_quota ? `of ${clinic.monthly_quota.toLocaleString('en-IN')} monthly quota` : 'No quota set'}
          tone="violet"
          icon={<Activity className="h-[18px] w-[18px]" aria-hidden />}
        />
        <StatCard label="Pending invitations" value={pending.length} subtext={`${consultationsTotal.toLocaleString('en-IN')} consultations all-time`} tone="amber" icon={<MailPlus className="h-[18px] w-[18px]" aria-hidden />} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="space-y-6">
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Facility</h2>
            </div>
            <dl className="card-body space-y-4 text-sm">
              <div className="flex gap-3">
                <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-subtle" aria-hidden />
                <div>
                  <dt className="text-xs text-muted">Clinic name</dt>
                  <dd className="font-medium text-ink">{clinic.name}</dd>
                </div>
              </div>
              <div className="flex gap-3">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-subtle" aria-hidden />
                <div>
                  <dt className="text-xs text-muted">Address</dt>
                  <dd className="text-ink-soft">{clinic.address || 'Not on file'}</dd>
                </div>
              </div>
              <div className="flex gap-3">
                <Phone className="mt-0.5 h-4 w-4 shrink-0 text-subtle" aria-hidden />
                <div>
                  <dt className="text-xs text-muted">Phone</dt>
                  <dd className="text-ink-soft">{clinic.phone || 'Not on file'}</dd>
                </div>
              </div>
              <div className="border-t border-line pt-4">
                <dt className="mb-2 text-xs text-muted">Monthly consultation quota</dt>
                <dd>
                  <QuotaBar used={consultationsThisMonth} quota={clinic.monthly_quota} />
                </dd>
              </div>
            </dl>
          </section>

          <section className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
            <p>
              <span className="font-semibold">Clinical data stays in the clinic.</span> Administrators manage configuration and access; patient charts,
              transcripts and notes are not visible here.
            </p>
          </section>
        </div>

        <div className="space-y-6 xl:col-span-2">
          <section className="card overflow-hidden">
            <div className="card-header items-center">
              <div>
                <h2 className="card-title">Members</h2>
                <p className="card-subtitle">Clinicians and staff with access to this clinic.</p>
              </div>
              <span className="badge-gray">{members.length}</span>
            </div>
            {members.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Member</th>
                      <th>Role</th>
                      <th>Account</th>
                      <th>Joined</th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((m) => (
                      <tr key={m.key}>
                        <td>
                          <div className="flex items-center gap-3">
                            <Avatar name={m.name} />
                            <div className="min-w-0">
                              <p className="truncate font-medium text-ink">{m.name}</p>
                              <p className="truncate text-xs text-muted">{m.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="capitalize">{m.role}</td>
                        <td>
                          <StatusPill status={(m.accountStatus || 'active').toUpperCase()} label={(m.accountStatus || 'active').replace(/^\w/, (c) => c.toUpperCase())} />
                        </td>
                        <td className="whitespace-nowrap text-xs text-muted">{new Date(m.joinedAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                compact
                icon={<Users className="h-5 w-5" aria-hidden />}
                title="No members yet"
                description="Invite the clinic’s first clinician to get started."
                action={
                  <Link href={`/admin/invitations/new?clinicId=${clinic.id}`} className="btn-secondary btn-sm">
                    <UserPlus className="h-3.5 w-3.5" aria-hidden />
                    Invite clinician
                  </Link>
                }
              />
            )}
          </section>

          {invitations.length > 0 && (
            <section className="card overflow-hidden">
              <div className="card-header items-center">
                <div>
                  <h2 className="card-title">Invitations</h2>
                  <p className="card-subtitle">Single-use links issued for this clinic.</p>
                </div>
                <Link href="/admin/invitations" className="text-xs font-semibold text-brand-600 hover:text-brand-700">
                  Manage
                </Link>
              </div>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Email</th>
                      <th>Role</th>
                      <th>Status</th>
                      <th>Expires</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invitations.map((inv) => (
                      <tr key={inv.id}>
                        <td className="font-medium text-ink">{inv.email}</td>
                        <td className="capitalize">{inv.role}</td>
                        <td>
                          <StatusPill status={inv.status.toUpperCase()} label={inv.status.replace(/^\w/, (c) => c.toUpperCase())} />
                        </td>
                        <td className="whitespace-nowrap text-xs text-muted">{new Date(inv.expires_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
