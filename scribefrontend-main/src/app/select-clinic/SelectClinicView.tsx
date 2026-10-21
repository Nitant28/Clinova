'use client'

import { useState } from 'react'
import { ArrowRight, Building2, Loader2, LogOut } from 'lucide-react'
import { AuthAlert, AuthShell } from '@/components/auth/AuthShell'

export type ClinicChoice = { clinicId: string; name: string; role: string; active: boolean }

export function SelectClinicView({ name, clinics, issue }: { name: string | null; clinics: ClinicChoice[]; issue: string | null }) {
  const [pending, setPending] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function choose(clinicId: string) {
    if (pending) return
    setPending(clinicId)
    setError(null)
    try {
      const res = await fetch('/api/session/clinic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clinicId }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(typeof payload.error === 'string' ? payload.error : 'Could not open this clinic')
      window.location.assign('/dashboard')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open this clinic')
      setPending(null)
    }
  }

  async function signOut() {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {})
    window.location.assign('/login')
  }

  const signOutButton = (
    <button type="button" onClick={signOut} className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-brand-700">
      <LogOut className="h-3.5 w-3.5" aria-hidden />
      Sign out
    </button>
  )

  if (issue) {
    return (
      <AuthShell eyebrow="Doctor portal" title="Workspace unavailable" footer={<div className="text-center">{signOutButton}</div>}>
        <AuthAlert tone="error">{issue}</AuthAlert>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      eyebrow="Doctor portal"
      title={name ? `Welcome, ${name.split(' ')[0]}` : 'Choose a clinic'}
      description="You work at more than one clinic. Pick where you’re seeing patients now — you can switch any time from Settings."
      footer={<div className="text-center">{signOutButton}</div>}
    >
      {error && <AuthAlert tone="error">{error}</AuthAlert>}
      <div className="space-y-2.5" role="list">
        {clinics.map((c) => (
          <button
            key={c.clinicId}
            type="button"
            role="listitem"
            disabled={Boolean(pending)}
            onClick={() => void choose(c.clinicId)}
            className="group flex w-full items-center gap-4 rounded-2xl border border-line-strong bg-white p-4 text-left shadow-card transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-card-hover disabled:opacity-60"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-inset ring-brand-100">
              <Building2 className="h-5 w-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-ink">{c.name}</span>
              <span className="block text-xs capitalize text-muted">{c.role}</span>
            </span>
            {pending === c.clinicId ? (
              <Loader2 className="h-4 w-4 animate-spin text-brand-600" aria-hidden />
            ) : (
              <ArrowRight className="h-4 w-4 text-subtle transition group-hover:translate-x-0.5 group-hover:text-brand-600" aria-hidden />
            )}
          </button>
        ))}
      </div>
    </AuthShell>
  )
}
