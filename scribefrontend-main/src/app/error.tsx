'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { AlertTriangle, RotateCcw } from 'lucide-react'
import { StatusScreen } from '@/components/ui/StatusScreen'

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
    <StatusScreen
      icon={AlertTriangle}
      tone="danger"
      title="Something went wrong"
      description="An unexpected error occurred while loading this page. Nothing you entered was lost on the server — try again."
      actions={
        <>
          <button type="button" onClick={() => reset()} className="btn-primary">
            <RotateCcw className="h-4 w-4" aria-hidden />
            Try again
          </button>
          <Link href="/dashboard" className="btn-secondary">
            Return to dashboard
          </Link>
        </>
      }
    />
  )
}
