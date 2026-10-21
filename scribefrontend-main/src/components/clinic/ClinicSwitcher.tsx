'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Building2, Check, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

type ClinicOption = {
  clinicId: string
  name: string
  role: string
}

/** Explicit clinic selection for clinicians who belong to more than one clinic. */
export default function ClinicSwitcher({ clinics, currentClinicId }: { clinics: ClinicOption[]; currentClinicId: string | null }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [selected, setSelected] = useState(currentClinicId ?? clinics[0]?.clinicId ?? null)
  const [error, setError] = useState<string | null>(null)

  if (clinics.length < 2) return null

  async function choose(clinicId: string) {
    if (clinicId === selected || pending) return
    setError(null)
    const res = await fetch('/api/session/clinic', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clinicId }),
    })
    const payload = await res.json().catch(() => ({}))
    if (!res.ok) {
      setError(typeof payload.error === 'string' ? payload.error : 'Could not switch clinic')
      return
    }
    setSelected(clinicId)
    startTransition(() => router.refresh())
  }

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Active clinic</h2>
          <p className="card-subtitle">Patients, queue and records are shown for the selected clinic only.</p>
        </div>
        {pending && <Loader2 className="h-4 w-4 animate-spin text-brand-600" aria-label="Switching clinic" />}
      </div>
      <div className="grid gap-2 p-4 sm:grid-cols-2" role="radiogroup" aria-label="Active clinic">
        {clinics.map((c) => {
          const active = c.clinicId === selected
          return (
            <button
              key={c.clinicId}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={pending}
              onClick={() => void choose(c.clinicId)}
              className={cn(
                'flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition',
                active ? 'border-brand-300 bg-brand-50 ring-4 ring-brand-500/10' : 'border-line hover:border-brand-200 hover:bg-surface-raised',
              )}
            >
              <span className={cn('flex h-9 w-9 items-center justify-center rounded-xl', active ? 'bg-brand-600 text-white' : 'bg-slate-100 text-muted')}>
                <Building2 className="h-4 w-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-ink">{c.name}</span>
                <span className="block text-xs capitalize text-muted">{c.role}</span>
              </span>
              {active && <Check className="h-4 w-4 text-brand-600" aria-hidden />}
            </button>
          )
        })}
      </div>
      {error && <p className="px-6 pb-4 text-sm text-rose-700">{error}</p>}
    </section>
  )
}
