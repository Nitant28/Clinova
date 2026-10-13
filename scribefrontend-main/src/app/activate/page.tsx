'use client'

import React, { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'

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
    <div className="min-h-screen bg-canvas flex flex-col justify-center items-center px-4 py-12">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-line p-8 space-y-6">
        <div className="text-center space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 border border-brand-200 text-brand-700 text-xl font-bold">
            🔑
          </div>
          <h1 className="text-2xl font-bold text-ink">Activate Doctor Account</h1>
          <p className="text-sm text-muted">
            Enter your invitation token or paste your clinic onboarding link below to set your password and access the clinical workstation.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-ink uppercase tracking-wider mb-1.5">
              Invitation Token or Full Link
            </label>
            <input
              type="text"
              required
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              placeholder="Paste invite link or token here…"
              className="input-base w-full text-sm font-mono"
            />
          </div>

          <button
            type="submit"
            className="btn-primary w-full py-2.5 text-sm font-medium"
          >
            Continue to Account Setup &rarr;
          </button>
        </form>

        <div className="border-t border-line pt-4 text-center space-y-2 text-xs text-muted">
          <p>
            Already have a working password?{' '}
            <Link href="/login" className="text-brand-600 font-semibold hover:underline">
              Sign In to Doctor Portal
            </Link>
          </p>
          <p>
            Lost your link? Contact your clinic administrator or{' '}
            <Link href="/admin/login" className="text-brand-600 hover:underline">
              access the Super Admin portal
            </Link>
            .
          </p>
        </div>
      </div>
    </div>
  )
}

export default function ActivatePage() {
  return (
    <React.Suspense fallback={<div className="min-h-screen bg-canvas flex items-center justify-center text-sm text-muted">Loading activation...</div>}>
      <ActivateContent />
    </React.Suspense>
  )
}
