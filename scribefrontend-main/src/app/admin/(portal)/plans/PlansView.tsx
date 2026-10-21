import { Building2, Check, HardDrive, Layers, Stethoscope } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { PLAN_LIMITS, type PlanTier } from '@/lib/plans/limits'
import { cn } from '@/lib/utils'

const TAGLINE: Record<PlanTier, string> = {
  starter: 'For single-doctor practices getting started.',
  professional: 'For busy clinics with a full daily queue.',
  enterprise: 'For hospital departments and groups.',
}

export function PlansView({ clinicsByTier }: { clinicsByTier: Record<PlanTier, number> }) {
  const tiers = Object.keys(PLAN_LIMITS) as PlanTier[]
  return (
    <div className="page">
      <PageHeader
        eyebrow="Configuration"
        title="Plans"
        description="Each clinic is on one plan, which sets its default monthly consultation and storage quotas. Billing is not connected yet."
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {tiers.map((tier) => {
          const limits = PLAN_LIMITS[tier]
          const featured = tier === 'professional'
          return (
            <section
              key={tier}
              className={cn(
                'relative flex flex-col overflow-hidden rounded-2xl border bg-white p-6 shadow-card',
                featured ? 'border-brand-300 ring-4 ring-brand-500/10' : 'border-line',
              )}
            >
              {featured && <div className="absolute inset-x-0 top-0 h-1 bg-brand-gradient" aria-hidden />}
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-inset ring-brand-100">
                  <Layers className="h-5 w-5" aria-hidden />
                </span>
                {featured && <span className="badge-blue">Default for new clinics</span>}
              </div>
              <h2 className="mt-4 font-display text-xl font-bold capitalize tracking-tight text-ink">{tier}</h2>
              <p className="mt-1 text-sm text-muted">{TAGLINE[tier]}</p>

              <dl className="mt-5 grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-surface-raised p-3">
                  <dt className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
                    <Stethoscope className="h-3.5 w-3.5" aria-hidden />
                    Consultations / mo
                  </dt>
                  <dd className="mt-1 font-display text-lg font-semibold tabular-nums text-ink">{limits.monthlyConsultations.toLocaleString('en-IN')}</dd>
                </div>
                <div className="rounded-xl bg-surface-raised p-3">
                  <dt className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
                    <HardDrive className="h-3.5 w-3.5" aria-hidden />
                    Storage
                  </dt>
                  <dd className="mt-1 font-display text-lg font-semibold tabular-nums text-ink">{Math.round(limits.storageMb / 1024)} GB</dd>
                </div>
              </dl>

              <p className="mt-5 flex items-center gap-2 text-sm text-ink-soft">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                  <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
                </span>
                All clinical features included
              </p>

              <div className="mt-6 flex items-center justify-between border-t border-line pt-4 text-sm">
                <span className="flex items-center gap-1.5 text-muted">
                  <Building2 className="h-4 w-4" aria-hidden />
                  Clinics on this plan
                </span>
                <span className="font-display text-lg font-semibold tabular-nums text-ink">{clinicsByTier[tier] ?? 0}</span>
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
