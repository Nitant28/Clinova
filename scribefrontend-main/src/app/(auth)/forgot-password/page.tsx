'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Loader2, Mail, MailCheck } from 'lucide-react'
import { createClient } from '@/lib/db/supabase/client'
import { AuthAlert, AuthShell } from '@/components/auth/AuthShell'

/**
 * Self-service password reset. Supabase emails a one-time recovery link to the account owner,
 * so no administrator ever sees or sets a doctor's password.
 */
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (state === 'sending') return
    setState('sending')
    try {
      const supabase = createClient()
      await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
        redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
      })
      // Same message whether or not the account exists (no account enumeration).
      setState('sent')
    } catch {
      setState('error')
    }
  }

  return (
    <AuthShell
      eyebrow="Account recovery"
      title="Reset your password"
      description="Enter your work email and we’ll send a one-time link to set a new password. No administrator ever sees it."
      footer={
        <p className="text-center text-xs">
          <Link href="/login" className="inline-flex items-center gap-1 font-medium text-muted hover:text-brand-700">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            Back to sign in
          </Link>
        </p>
      }
    >
      {state === 'sent' ? (
        <div className="rounded-2xl border border-brand-200 bg-brand-50 p-5 text-center" role="status">
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-white text-brand-600 shadow-card">
            <MailCheck className="h-5 w-5" aria-hidden />
          </span>
          <p className="mt-3 font-display text-base font-semibold text-ink">Check your inbox</p>
          <p className="mt-1 text-sm text-ink-soft">
            If an account exists for <span className="font-medium">{email}</span>, a reset link is on its way. Check spam if it doesn’t arrive in a
            minute.
          </p>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-5">
          <div>
            <label htmlFor="fp-email" className="label">
              Work email
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden />
              <input
                id="fp-email"
                type="email"
                required
                autoComplete="email"
                className="input pl-10"
                placeholder="doctor@clinic.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>
          {state === 'error' && <AuthAlert tone="error">Could not send the reset email. Try again in a minute.</AuthAlert>}
          <button type="submit" className="btn-primary btn-lg w-full" disabled={state === 'sending'}>
            {state === 'sending' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            {state === 'sending' ? 'Sending…' : 'Send reset link'}
          </button>
        </form>
      )}
    </AuthShell>
  )
}
