'use client'

import { useEffect } from 'react'
import Link from 'next/link'

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('Super Admin Portal Error:', error)
  }, [error])

  return (
    <div className="p-8 max-w-lg mx-auto text-center my-12 bg-white border border-rose-200 rounded-2xl shadow-sm">
      <div className="mx-auto w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center font-bold mb-4">
        ⚠️
      </div>
      <h2 className="text-xl font-bold text-ink mb-2">Platform Administration Error</h2>
      <p className="text-xs text-muted mb-6">
        {error.message || 'An operational error occurred while loading platform metrics.'}
      </p>
      <div className="flex justify-center gap-3">
        <button
          onClick={() => reset()}
          className="btn-primary text-xs"
        >
          Reload Section
        </button>
        <Link
          href="/admin/dashboard"
          className="btn-secondary text-xs"
        >
          Admin Overview
        </Link>
      </div>
    </div>
  )
}
