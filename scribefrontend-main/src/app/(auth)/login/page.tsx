'use client'

import React, { useState, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const nextUrl = searchParams.get('next') || '/dashboard'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)
    setSubmitting(true)

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })

      const data = await res.json()

      if (!res.ok) {
        throw new Error(data.error || 'Login failed. Please check your credentials.')
      }

      router.push(data.redirectTo || nextUrl)
      router.refresh()
    } catch (err: unknown) {
      const error = err as Error
      setErrorMessage(error.message || 'An unexpected authentication error occurred.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-canvas flex">
      {/* Left Panel — Brand */}
      <div className="hidden lg:flex lg:w-1/2 bg-brand-800 flex-col justify-between p-12">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/>
              <path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/>
            </svg>
          </div>
          <span className="font-semibold text-white text-lg tracking-tight">MediKiosk</span>
        </div>

        <div>
          <blockquote className="text-brand-100 text-2xl font-light leading-relaxed mb-8">
            &ldquo;A clinical workspace designed around how doctors think — secure, multi-tenant, and privacy-first.&rdquo;
          </blockquote>
          <div className="space-y-4">
            {[
              { icon: '🔒', label: 'DPDP & HIPAA-compliant security' },
              { icon: '🏥', label: 'Tenant-isolated clinical records' },
              { icon: '🎙️', label: 'Speech-to-text with speaker diarization' },
              { icon: '🛡️', label: 'Automated drug & allergy safety engine' },
            ].map((item) => (
              <div key={item.label} className="flex items-center gap-3 text-brand-200 text-sm">
                <span className="text-lg">{item.icon}</span>
                <span>{item.label}</span>
              </div>
            ))}
          </div>
        </div>

        <p className="text-brand-300 text-xs">© 2026 MediKiosk Clinical Systems</p>
      </div>

      {/* Right Panel — Login Form */}
      <div className="flex flex-1 flex-col justify-center px-8 sm:px-16 lg:px-24">
        <div className="w-full max-w-sm mx-auto">
          {/* Mobile logo */}
          <div className="lg:hidden flex items-center gap-2 mb-8">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-800">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/>
                <path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/>
              </svg>
            </div>
            <span className="font-semibold text-foreground text-base tracking-tight">MediKiosk</span>
          </div>

          <div className="mb-8">
            <h1 className="text-2xl font-semibold text-foreground tracking-tight">Doctor Portal Sign In</h1>
            <p className="text-sm text-muted mt-1.5">Enter your clinic credentials to access the consultation workspace.</p>
          </div>

          {errorMessage && (
            <div className="mb-6 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs space-y-2">
              <div className="flex items-start gap-2.5">
                <span className="text-base leading-none">⚠️</span>
                <div>
                  <strong className="block font-semibold">Authentication Error</strong>
                  <span>{errorMessage}</span>
                </div>
              </div>
              <div className="pt-2 border-t border-rose-200/60 flex flex-col gap-1 text-[11px] text-rose-700">
                <span>
                  💡 <strong>First time or invalid credentials?</strong> If your clinic administrator recently created your account, you can activate it or set your password:
                </span>
                <Link
                  href="/activate"
                  className="inline-flex items-center gap-1 font-semibold text-rose-900 underline hover:no-underline mt-0.5"
                >
                  Activate Account via Invitation Token / Link &rarr;
                </Link>
              </div>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-foreground mb-1.5">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="doctor@clinic.com"
                className="input-base w-full"
                autoComplete="email"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-foreground">Password</label>
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="text-xs text-brand-600 hover:text-brand-800 font-medium"
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="input-base w-full"
                autoComplete="current-password"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="btn-primary w-full py-3 text-[15px]"
            >
              {submitting ? (
                <>
                  <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"/>
                  </svg>
                  Signing in…
                </>
              ) : 'Sign In'}
            </button>
          </form>

          <div className="mt-8 border-t border-line pt-6 text-center space-y-2">
            <p className="text-xs text-muted">
              First time here? Doctors are onboarded via clinic invitation links.
            </p>
            <p className="text-xs">
              <Link href="/admin/login" className="text-brand-600 hover:text-brand-800 font-medium">
                Platform Administrator? Access Super Admin portal &rarr;
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-canvas flex items-center justify-center text-sm text-muted">Loading MediKiosk...</div>}>
      <LoginForm />
    </Suspense>
  )
}
