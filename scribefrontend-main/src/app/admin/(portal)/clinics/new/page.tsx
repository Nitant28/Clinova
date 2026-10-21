'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { AlertCircle, Building2, Check, Loader2 } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { PLAN_LIMITS, type PlanTier } from '@/lib/plans/limits'
import { cn } from '@/lib/utils'

export default function NewClinicPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [planTier, setPlanTier] = useState<PlanTier>('professional')

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError(null)

    const formData = new FormData(event.currentTarget)
    const data = {
      name: formData.get('name') as string,
      code: formData.get('code') as string,
      address: formData.get('address') as string,
      phone: formData.get('phone') as string,
      planTier: planTier,
    }

    try {
      const res = await fetch('/api/admin/clinics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })

      if (!res.ok) {
        const result = await res.json()
        throw new Error(result.error || 'Failed to create clinic')
      }

      router.push('/admin/clinics')
      router.refresh()
    } catch (err: any) {
      setError(err.message || 'An error occurred while creating clinic.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="page-narrow">
      <PageHeader
        breadcrumbs={[{ label: 'Clinics', href: '/admin/clinics' }, { label: 'New clinic' }]}
        title="Onboard a clinic"
        description="Create a tenant. You can invite its clinicians right after."
      />

      {error && (
        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden />
          <span>
            <span className="block font-semibold">Couldn’t create the clinic</span>
            {error}
          </span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="card overflow-hidden">
        <div className="card-body space-y-8">
          <section>
            <h2 className="card-title">Clinic details</h2>
            <p className="card-subtitle">Shown to clinicians and on patient check-in pages.</p>
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="name" className="label">
                  Clinic name *
                </label>
                <input type="text" name="name" id="name" required className="input" placeholder="e.g. Sunrise ENT Clinic" />
              </div>
              <div>
                <label htmlFor="code" className="label">
                  Clinic code *
                </label>
                <input type="text" name="code" id="code" required className="input font-mono uppercase" placeholder="SUNRISE-01" />
                <p className="hint">Unique, permanent identifier.</p>
              </div>
              <div>
                <label htmlFor="phone" className="label">
                  Phone
                </label>
                <input type="tel" name="phone" id="phone" placeholder="+91 98765 43210" className="input" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="address" className="label">
                  Address
                </label>
                <textarea name="address" id="address" rows={2} placeholder="Building, street, city, state, PIN" className="input" />
              </div>
            </div>
          </section>

          <section className="border-t border-line pt-6">
            <h2 className="card-title">Plan</h2>
            <p className="card-subtitle">Sets the clinic’s monthly consultation and storage quotas.</p>
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Plan">
              {(Object.keys(PLAN_LIMITS) as PlanTier[]).map((tier) => {
                const active = planTier === tier
                const limits = PLAN_LIMITS[tier]
                return (
                  <button
                    key={tier}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setPlanTier(tier)}
                    className={cn(
                      'relative rounded-xl border p-4 text-left transition',
                      active ? 'border-brand-400 bg-brand-50 ring-4 ring-brand-500/10' : 'border-line-strong bg-white hover:border-brand-200',
                    )}
                  >
                    <span className={cn('block text-sm font-semibold capitalize', active ? 'text-brand-700' : 'text-ink')}>{tier}</span>
                    <span className="mt-1 block text-xs text-muted">{limits.monthlyConsultations.toLocaleString('en-IN')} consultations / month</span>
                    <span className="block text-xs text-muted">{Math.round(limits.storageMb / 1024)} GB storage</span>
                    {active && (
                      <span className="absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-full bg-brand-600 text-white">
                        <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </section>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-line bg-surface-raised px-5 py-4 sm:px-6">
          <Link href="/admin/clinics" className="btn-secondary">
            Cancel
          </Link>
          <button type="submit" disabled={loading} className="btn-primary">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Building2 className="h-4 w-4" aria-hidden />}
            {loading ? 'Creating…' : 'Create clinic'}
          </button>
        </div>
      </form>
    </div>
  )
}
