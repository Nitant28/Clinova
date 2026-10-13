'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'

type ClinicOption = {
  clinicId: string
  name: string
  role: string
}

export default function ClinicSwitcher({
  clinics,
  currentClinicId,
}: {
  clinics: ClinicOption[]
  currentClinicId: string | null
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  if (clinics.length < 2) return null

  async function onChange(clinicId: string) {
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
    startTransition(() => router.refresh())
  }

  return (
    <div className="mb-8 rounded-xl border border-line bg-white p-4">
      <label htmlFor="clinic-switcher" className="block text-sm font-semibold text-ink mb-2">
        Active clinic
      </label>
      <select
        id="clinic-switcher"
        className="w-full rounded-lg border border-line px-3 py-2 text-sm"
        defaultValue={currentClinicId ?? clinics[0]?.clinicId}
        disabled={pending}
        onChange={(e) => void onChange(e.target.value)}
      >
        {clinics.map((c) => (
          <option key={c.clinicId} value={c.clinicId}>
            {c.name} ({c.role})
          </option>
        ))}
      </select>
      {error ? <p className="mt-2 text-xs text-rose-600">{error}</p> : null}
    </div>
  )
}
