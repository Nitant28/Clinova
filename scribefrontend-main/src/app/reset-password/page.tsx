'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { KeyRound, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/db/supabase/client'
import { AuthAlert, AuthShell } from '@/components/auth/AuthShell'

/** Reached from the emailed recovery link (via /auth/callback, which establishes the recovery session). */
export default function ResetPasswordPage() {
  const router = useRouter()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (saving) return
    setError(null)
    if (password.length < 8) return setError('Password must be at least 8 characters')
    if (password !== confirm) return setError('Passwords do not match')
    setSaving(true)
    try {
      const supabase = createClient()
      const { error: updateError } = await supabase.auth.updateUser({ password })
      if (updateError) throw updateError
      await supabase.auth.signOut()
      router.push(`/login?message=${encodeURIComponent('Password updated. Sign in with your new password.')}`)
    } catch {
      setError('The reset link has expired or was already used. Request a new one.')
      setSaving(false)
    }
  }

  return (
    <AuthShell eyebrow="Account recovery" title="Set a new password" description="Use at least 8 characters. You’ll sign in again with the new password.">
      <form onSubmit={submit} className="space-y-5">
        <div>
          <label htmlFor="rp-pass" className="label">
            New password
          </label>
          <input
            id="rp-pass"
            type="password"
            required
            minLength={8}
            maxLength={72}
            autoComplete="new-password"
            className="input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="rp-confirm" className="label">
            Confirm password
          </label>
          <input
            id="rp-confirm"
            type="password"
            required
            minLength={8}
            maxLength={72}
            autoComplete="new-password"
            className="input"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </div>
        {error && <AuthAlert tone="error">{error}</AuthAlert>}
        <button type="submit" className="btn-primary btn-lg w-full" disabled={saving}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <KeyRound className="h-4 w-4" aria-hidden />}
          {saving ? 'Saving…' : 'Update password'}
        </button>
      </form>
    </AuthShell>
  )
}
