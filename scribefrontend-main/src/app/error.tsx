'use client'

import { useEffect } from 'react'
import Link from 'next/link'

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('Unhandled runtime error:', error)
  }, [error])

  return (
    <div className="min-h-screen bg-canvas flex flex-col items-center justify-center px-4 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 mb-6">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
        </svg>
      </div>
      <h1 className="text-2xl font-bold text-ink mb-2">Something went wrong</h1>
      <p className="text-sm text-muted mb-8 max-w-sm">
        An unexpected error occurred while rendering this page. Our team has logged the event.
      </p>
      <div className="flex gap-3">
        <button
          onClick={() => reset()}
          className="btn-primary text-sm"
        >
          Try Again
        </button>
        <Link
          href="/dashboard"
          className="btn-secondary text-sm"
        >
          Return to Dashboard
        </Link>
      </div>
    </div>
  )
}
