'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { normalizeRegistrationNumber, REGISTRATION_PLACEHOLDER } from '@/features/auth/registration-number'

export default function InviteForm({
  token,
  email,
  existingAccount,
  role,
}: {
  token: string
  email: string
  /** Invited role; doctors give their medical registration number once, here, and are never asked again. */
  role?: string
  /** The email already has a MediKiosk account: confirm with its current password; nothing about it is changed. */
  existingAccount: boolean
}) {
  const router = useRouter()
  const inFlight = useRef(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const askRegistration = !existingAccount && role === 'doctor'

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (inFlight.current) return
    setError(null)

    const formData = new FormData(event.currentTarget)
    const password = String(formData.get('password') || '')
    const fullName = String(formData.get('fullName') || '')

    if (!existingAccount && password !== String(formData.get('confirmPassword') || '')) {
      setError('Passwords do not match')
      return
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters')
      return
    }
    const registration = normalizeRegistrationNumber(formData.get('registrationNumber'), { required: askRegistration })
    if (registration.ok === false) {
      setError(registration.error)
      return
    }

    inFlight.current = true
    setLoading(true)
    try {
      const res = await fetch('/api/invite/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password, fullName, registrationNumber: registration.value }),
      })
      const result = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(result.error || 'Failed to accept invitation')
      router.push(`/login?message=${encodeURIComponent(result.message || 'Invitation accepted. Please sign in.')}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to accept invitation')
      inFlight.current = false
      setLoading(false)
    }
  }

  return (
    <form className="space-y-5" onSubmit={handleSubmit}>
      <div>
        <label htmlFor="email" className="label">
          Email address
        </label>
        <input id="email" name="email" type="email" value={email} disabled className="input" />
      </div>
      {existingAccount ? (
        <p className="rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-xs leading-relaxed text-brand-900">
          You already have a MediKiosk account. Enter your current password to add this clinic to it. Your password and account details will not
          change.
        </p>
      ) : (
        <div>
          <label htmlFor="fullName" className="label">
            Full name
          </label>
          <input id="fullName" name="fullName" type="text" required autoComplete="name" className="input" placeholder="Dr. Priya Sharma" />
        </div>
      )}
      {askRegistration && (
        <div>
          <label htmlFor="registrationNumber" className="label">
            Medical registration number
          </label>
          <input
            id="registrationNumber"
            name="registrationNumber"
            type="text"
            required
            minLength={3}
            maxLength={40}
            autoComplete="off"
            className="input font-mono"
            placeholder={REGISTRATION_PLACEHOLDER}
          />
          <p className="hint">You enter this once — it is saved and printed on every report you sign. If it ever needs correcting, your administrator can update it.</p>
        </div>
      )}
      <div>
        <label htmlFor="password" className="label">
          {existingAccount ? 'Your current password' : 'Create password'}
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          minLength={8}
          maxLength={72}
          autoComplete={existingAccount ? 'current-password' : 'new-password'}
          className="input"
        />
        {!existingAccount && <p className="hint">At least 8 characters. Only you will ever know it.</p>}
      </div>
      {!existingAccount && (
        <div>
          <label htmlFor="confirmPassword" className="label">
            Confirm password
          </label>
          <input id="confirmPassword" name="confirmPassword" type="password" required minLength={8} maxLength={72} autoComplete="new-password" className="input" />
        </div>
      )}

      {error && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
          {error}
        </p>
      )}

      <button type="submit" disabled={loading} className="btn-primary btn-lg w-full">
        {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
        {loading ? 'Please wait…' : existingAccount ? 'Join clinic' : 'Create account & join clinic'}
      </button>
    </form>
  )
}
