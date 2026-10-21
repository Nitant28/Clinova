import Link from 'next/link'
import { Activity, BadgeCheck, BarChart3, FileImage, Sparkles } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatCard } from '@/components/ui/StatCard'
import { EmptyState } from '@/components/ui/EmptyState'
import { QuotaBar } from '../clinics/ClinicsView'
import type { ClinicStatsRow } from '@/lib/admin/clinic-stats'

export type UsageTotals = { consultations: number; completed: number; aiSummaries: number; mediaUploads: number }

export function UsageView({ totals, clinics }: { totals: UsageTotals; clinics: ClinicStatsRow[] }) {
  const sorted = [...clinics].sort((a, b) => b.consultations_this_month - a.consultations_this_month)
  const nearLimit = clinics.filter((c) => c.monthly_quota && c.consultations_this_month / c.monthly_quota >= 0.8).length
  return (
    <div className="page">
      <PageHeader
        eyebrow="Operations"
        title="Usage"
        description="Platform activity over the last 30 days, and each clinic’s consultations against its monthly quota."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Consultations" value={totals.consultations.toLocaleString('en-IN')} subtext="Started in the last 30 days" icon={<Activity className="h-[18px] w-[18px]" aria-hidden />} />
        <StatCard
          label="Signed notes"
          value={totals.completed.toLocaleString('en-IN')}
          subtext={totals.consultations ? `${Math.round((totals.completed / totals.consultations) * 100)}% of consultations` : 'No consultations yet'}
          tone="green"
          icon={<BadgeCheck className="h-[18px] w-[18px]" aria-hidden />}
        />
        <StatCard label="AI summaries" value={totals.aiSummaries.toLocaleString('en-IN')} subtext="Visit summaries generated" tone="violet" icon={<Sparkles className="h-[18px] w-[18px]" aria-hidden />} />
        <StatCard label="Media uploads" value={totals.mediaUploads.toLocaleString('en-IN')} subtext="Photos, videos and documents" tone="amber" icon={<FileImage className="h-[18px] w-[18px]" aria-hidden />} />
      </div>

      <section className="card mt-6 overflow-hidden">
        <div className="card-header items-center">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-inset ring-brand-100">
              <BarChart3 className="h-[18px] w-[18px]" aria-hidden />
            </span>
            <div>
              <h2 className="card-title">Quota by clinic</h2>
              <p className="card-subtitle">Consultations started this calendar month (UTC).</p>
            </div>
          </div>
          {nearLimit > 0 && <span className="badge-amber">{nearLimit} near limit</span>}
        </div>
        {sorted.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Clinic</th>
                  <th>Plan</th>
                  <th>Clinicians</th>
                  <th>This month</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link href={`/admin/clinics/${c.id}`} className="font-medium text-ink hover:text-brand-700">
                        {c.name}
                      </Link>
                      <span className="block text-xs text-muted">{c.code}</span>
                    </td>
                    <td>
                      <span className="badge-blue capitalize">{c.plan_tier || '—'}</span>
                    </td>
                    <td className="tabular-nums">{c.doctors}</td>
                    <td>
                      <QuotaBar used={c.consultations_this_month} quota={c.monthly_quota} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState compact icon={<BarChart3 className="h-5 w-5" aria-hidden />} title="No clinics yet" description="Usage appears once clinics start consulting." />
        )}
      </section>
    </div>
  )
}
