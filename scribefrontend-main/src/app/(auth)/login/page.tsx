'use client'

import React, { useState, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { ArrowRight, Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react'
import { safeNextPath } from '@/lib/security/safe-redirect'
import { AuthAlert, AuthShell } from '@/components/auth/AuthShell'

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const nextUrl = safeNextPath(searchParams.get('next'))
  const notice = searchParams.get('message')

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

      router.push(safeNextPath(data.redirectTo, nextUrl))
      router.refresh()
    } catch (err: unknown) {
      const error = err as Error
      setErrorMessage(error.message || 'An unexpected authentication error occurred.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell
      eyebrow="Doctor portal"
      title="Welcome back"
      description="Sign in with your clinic account to open today’s queue."
      footer={
        <div className="space-y-2 text-center text-xs">
          <p>
            New to MediKiosk? Clinicians join through a clinic invitation —{' '}
            <Link href="/activate" className="link">
              activate your account
            </Link>
            .
          </p>
          <p>
            <Link href="/admin/login" className="inline-flex items-center gap-1 font-medium text-muted hover:text-brand-700">
              Platform administrator sign-in
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </p>
        </div>
      }
    >
      {notice && !errorMessage && <AuthAlert tone="success">{notice}</AuthAlert>}

      {errorMessage && (
        <AuthAlert tone="error" title="We couldn’t sign you in">
          {errorMessage}
          <span className="mt-2 block text-xs text-rose-700">
            First time signing in?{' '}
            <Link href="/activate" className="font-semibold underline underline-offset-2 hover:no-underline">
              Activate your account with your invitation link
            </Link>
            .
          </span>
        </AuthAlert>
      )}

      <form onSubmit={handleLogin} className="space-y-5">
        <div>
          <label htmlFor="login-email" className="label">
            Work email
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden />
            <input
              id="login-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="doctor@clinic.com"
              className="input pl-10"
              autoComplete="email"
            />
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="login-password" className="text-[13px] font-medium text-ink-soft">
              Password
            </label>
            <Link href="/forgot-password" className="text-xs font-semibold text-brand-600 hover:text-brand-700">
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden />
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="input px-10"
              autoComplete="current-password"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-subtle transition hover:bg-brand-50 hover:text-brand-700"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
            </button>
          </div>
        </div>

        <button type="submit" disabled={submitting} className="btn-primary btn-lg w-full">
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              Signing in…
            </>
          ) : (
            <>
              Sign in
              <ArrowRight className="h-4 w-4" aria-hidden />
            </>
          )}
        </button>
      </form>
    </AuthShell>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-muted">Loading…</div>}>
      <LoginForm />
    </Suspense>
  )
}
