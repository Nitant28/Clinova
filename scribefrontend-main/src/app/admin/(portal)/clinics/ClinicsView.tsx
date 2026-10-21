import Link from 'next/link'
import { Building2, ChevronRight, Plus } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatusPill } from '@/components/ui/StatusPill'
import { EmptyState } from '@/components/ui/EmptyState'
import { cn } from '@/lib/utils'

export type ClinicListRow = {
  id: string
  name: string
  code: string
  status: string
  address: string | null
  plan_tier: string | null
  monthly_quota: number | null
  consultations_this_month: number
  doctors: number
  created_at: string
}

export function QuotaBar({ used, quota }: { used: number; quota: number | null }) {
  if (!quota) return <span className="text-xs text-muted">{used.toLocaleString('en-IN')} this month</span>
  const pct = Math.min(100, Math.round((used / quota) * 100))
  return (
    <div className="w-36">
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-medium tabular-nums text-ink">{used.toLocaleString('en-IN')}</span>
        <span className="tabular-nums text-muted">/ {quota.toLocaleString('en-IN')}</span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
        <div
          className={cn('h-full rounded-full', pct >= 90 ? 'bg-rose-500' : pct >= 70 ? 'bg-amber-500' : 'bg-brand-600')}
          style={{ width: `${Math.max(pct, used > 0 ? 3 : 0)}%` }}
        />
      </div>
    </div>
  )
}

export function ClinicsView({ clinics }: { clinics: ClinicListRow[] }) {
  return (
    <div className="page">
      <PageHeader
        eyebrow="Tenants"
        title="Clinics"
        description={`${clinics.length} clinic${clinics.length === 1 ? '' : 's'} on MediKiosk. Each clinic’s patient data is isolated from every other.`}
        actions={
          <Link href="/admin/clinics/new" className="btn-primary">
            <Plus className="h-4 w-4" aria-hidden />
            New clinic
          </Link>
        }
      />

      <section className="card overflow-hidden">
        {clinics.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Clinic</th>
                  <th>Code</th>
                  <th>Plan</th>
                  <th>Clinicians</th>
                  <th>Consultations this month</th>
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
                          <span className="block max-w-[220px] truncate font-medium text-ink">{clinic.name}</span>
                          <span className="block max-w-[220px] truncate text-xs text-muted">{clinic.address || 'No address on file'}</span>
                        </span>
                      </Link>
                    </td>
                    <td>
                      <span className="kbd">{clinic.code}</span>
                    </td>
                    <td>
                      <span className="badge-blue capitalize">{clinic.plan_tier || '—'}</span>
                    </td>
                    <td className="tabular-nums">{clinic.doctors}</td>
                    <td>
                      <QuotaBar used={clinic.consultations_this_month} quota={clinic.monthly_quota} />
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
            description="Create a clinic to start onboarding clinicians."
            action={
              <Link href="/admin/clinics/new" className="btn-primary">
                <Plus className="h-4 w-4" aria-hidden />
                New clinic
              </Link>
            }
          />
        )}
      </section>
    </div>
  )
}
