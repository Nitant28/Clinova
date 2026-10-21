'use client'

import React, { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { ArrowRight, Link2 } from 'lucide-react'
import { AuthShell } from '@/components/auth/AuthShell'

function ActivateContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const initialToken = searchParams.get('token') || ''

  const [inputVal, setInputVal] = useState(initialToken)

  // If initial token present, redirect immediately
  React.useEffect(() => {
    if (initialToken) {
      router.replace(`/invite/${initialToken}`)
    }
  }, [initialToken, router])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!inputVal.trim()) return

    // Extract token if user pasted full URL (e.g. http://localhost:3000/invite/xyz or ?token=xyz)
    let token = inputVal.trim()
    if (token.includes('/invite/')) {
      token = token.split('/invite/')[1]?.split('?')[0]?.split('#')[0] || token
    } else if (token.includes('token=')) {
      try {
        token = new URL(token).searchParams.get('token') || token
      } catch {}
    }

    router.push(`/invite/${token}`)
  }

  return (
    <AuthShell
      eyebrow="Account activation"
      title="Activate your account"
      description="Paste the invitation link (or just the token) your clinic sent you. You’ll set your own password on the next step."
      footer={
        <div className="space-y-2 text-center text-xs">
          <p>
            Already activated?{' '}
            <Link href="/login" className="link">
              Sign in
            </Link>
          </p>
          <p>Lost your link? Ask your clinic or platform administrator to resend the invitation.</p>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label htmlFor="activate-token" className="label">
            Invitation link or token
          </label>
          <div className="relative">
            <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden />
            <input
              id="activate-token"
              type="text"
              required
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              placeholder="https://…/invite/…"
              className="input pl-10 font-mono text-[13px]"
            />
          </div>
        </div>
        <button type="submit" className="btn-primary btn-lg w-full">
          Continue to account setup
          <ArrowRight className="h-4 w-4" aria-hidden />
        </button>
      </form>
    </AuthShell>
  )
}

export default function ActivatePage() {
  return (
    <React.Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-muted">Loading…</div>}>
      <ActivateContent />
    </React.Suspense>
  )
}
