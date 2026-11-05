'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { CheckCircle2, Loader2 } from 'lucide-react'
import { normalizeRegistrationNumber, REGISTRATION_PLACEHOLDER } from '@/features/auth/registration-number'

type Props = { userId: string; initialName: string; email: string; initialRegistration?: string }

export default function ProfileForm({ initialName, email, initialRegistration = '' }: Props) {
  const router = useRouter()
  const [name, setName] = useState(initialName)
  const [registration, setRegistration] = useState(initialRegistration)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (saving) return
    const reg = normalizeRegistrationNumber(registration)
    if (reg.ok === false) {
      setMsg({ kind: 'err', text: reg.error })
      return
    }
    setSaving(true)
    setMsg(null)
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName: name, registrationNumber: reg.value }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(typeof json.error === 'string' ? json.error : 'Could not save — please try again.')
      setRegistration(json.profile?.registration_number ?? '')
      setMsg({ kind: 'ok', text: 'Saved' })
      router.refresh()
    } catch (err) {
      setMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Could not save — please try again.' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={save} className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Profile</h2>
          <p className="card-subtitle">Your name and registration number appear on consent notices and signed reports.</p>
        </div>
      </div>
      <div className="card-body grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="profile-name" className="label">
            Display name
          </label>
          <input id="profile-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Dr. Yash Khanna" />
        </div>
        <div>
          <label htmlFor="profile-registration" className="label">
            Medical registration number
          </label>
          <input
            id="profile-registration"
            className="input font-mono"
            value={registration}
            maxLength={40}
            onChange={(e) => setRegistration(e.target.value)}
            placeholder={REGISTRATION_PLACEHOLDER}
          />
          <p className="hint">Required to sign reports. Printed with your signature.</p>
        </div>
        <div>
          <label htmlFor="profile-email" className="label">
            Email
          </label>
          <input id="profile-email" className="input" value={email} disabled />
          <p className="hint">Sign-in email. Contact your administrator to change it.</p>
        </div>
      </div>
      <div className="flex items-center justify-end gap-3 border-t border-line bg-surface-raised px-5 py-3.5 sm:px-6">
        {msg && (
          <span className={msg.kind === 'ok' ? 'inline-flex items-center gap-1.5 text-sm text-emerald-700' : 'text-sm text-rose-700'} role="status">
            {msg.kind === 'ok' && <CheckCircle2 className="h-4 w-4" aria-hidden />}
            {msg.text}
          </span>
        )}
        <button type="submit" disabled={saving || (name.trim() === initialName.trim() && registration.trim() === initialRegistration.trim())} className="btn-primary">
          {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {saving ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </form>
  )
}
