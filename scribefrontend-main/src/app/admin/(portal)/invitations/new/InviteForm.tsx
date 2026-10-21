'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { AlertCircle, Check, CheckCircle2, Copy, Link2, Loader2, Plus } from 'lucide-react'

type ClinicOption = { id: string; name: string }

export default function InviteForm({ clinics, defaultClinicId }: { clinics: ClinicOption[]; defaultClinicId?: string | null }) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [created, setCreated] = useState<{ link: string; email: string; expiresAt: string | null; clinicName: string } | null>(null)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError(null)

    const formData = new FormData(event.currentTarget)
    const email = String(formData.get('email') || '')
    const clinicId = String(formData.get('clinicId') || '')

    try {
      const res = await fetch('/api/admin/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, clinicId, role: formData.get('role') }),
      })
      const result = await res.json()
      if (!res.ok) throw new Error(result.error || 'Failed to generate invitation')

      setCreated({
        link: `${window.location.origin}/invite/${result.invitation.token}`,
        email,
        expiresAt: result.invitation.expires_at ?? null,
        clinicName: clinics.find((c) => c.id === clinicId)?.name ?? 'the clinic',
      })
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred while creating the invitation.')
    } finally {
      setLoading(false)
    }
  }

  function handleCopy() {
    if (!created) return
    void navigator.clipboard.writeText(created.link)
    setCopied(true)
    setTimeout(() => setCopied(false), 2500)
  }

  if (created) {
    return (
      <div className="card animate-fade-in-up overflow-hidden">
        <div className="h-1.5 bg-brand-gradient" aria-hidden />
        <div className="card-body space-y-6">
          <div className="text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-8 ring-emerald-50/60">
              <CheckCircle2 className="h-6 w-6" aria-hidden />
            </span>
            <h2 className="mt-4 font-display text-lg font-semibold text-ink">Invitation link ready</h2>
            <p className="mt-1 text-sm text-muted">
              Share it securely with <span className="font-medium text-ink-soft">{created.email}</span>. It works once.
            </p>
          </div>

          <div className="rounded-xl border border-line bg-surface-raised p-4">
            <label htmlFor="invite-link" className="label">
              Invitation link
            </label>
            <div className="flex gap-2">
              <input id="invite-link" type="text" readOnly value={created.link} className="input font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
              <button type="button" onClick={handleCopy} className="btn-primary shrink-0">
                {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4 text-sm">
              <div>
                <dt className="text-xs text-muted">Clinic</dt>
                <dd className="font-medium text-ink">{created.clinicName}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Expires</dt>
                <dd className="font-medium text-ink">
                  {created.expiresAt ? new Date(created.expiresAt).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : 'In 7 days'}
                </dd>
              </div>
            </dl>
          </div>

          <div className="flex flex-wrap justify-end gap-3">
            <Link href="/admin/invitations" className="btn-secondary">
              View all invitations
            </Link>
            <button
              type="button"
              onClick={() => {
                setCreated(null)
                setError(null)
              }}
              className="btn-primary"
            >
              <Plus className="h-4 w-4" aria-hidden />
              Create another
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="card overflow-hidden">
      <div className="card-body space-y-5">
        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label htmlFor="email" className="label">
            Clinician email *
          </label>
          <input type="email" name="email" id="email" required placeholder="priya.sharma@clinic.com" className="input" />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="clinicId" className="label">
              Clinic *
            </label>
            <select name="clinicId" id="clinicId" required className="input" defaultValue={defaultClinicId ?? ''}>
              <option value="">Select a clinic</option>
              {clinics.map((clinic) => (
                <option key={clinic.id} value={clinic.id}>
                  {clinic.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="role" className="label">
              Role *
            </label>
            <select name="role" id="role" required defaultValue="doctor" className="input">
              <option value="doctor">Doctor</option>
              <option value="staff">Clinical staff</option>
              <option value="admin">Clinic administrator</option>
            </select>
          </div>
        </div>

        <p className="flex items-start gap-2.5 rounded-xl border border-brand-100 bg-brand-50/60 px-4 py-3 text-xs leading-relaxed text-brand-900">
          <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden />
          MediKiosk doesn’t send email. You’ll get a single-use link to share securely; it expires in 7 days.
        </p>
      </div>

      <div className="flex items-center justify-end gap-3 border-t border-line bg-surface-raised px-5 py-4 sm:px-6">
        <Link href="/admin/invitations" className="btn-secondary">
          Cancel
        </Link>
        <button type="submit" disabled={loading} className="btn-primary">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Link2 className="h-4 w-4" aria-hidden />}
          {loading ? 'Generating…' : 'Generate invitation link'}
        </button>
      </div>
    </form>
  )
}
