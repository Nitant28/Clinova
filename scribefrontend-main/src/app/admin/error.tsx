'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { AlertTriangle, RotateCcw } from 'lucide-react'
import { StatusScreen } from '@/components/ui/StatusScreen'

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
    <StatusScreen
      fullPage={false}
      icon={AlertTriangle}
      tone="danger"
      title="This section couldn’t load"
      description={error.message || 'An operational error occurred while loading platform data.'}
      actions={
        <>
          <button type="button" onClick={() => reset()} className="btn-primary">
            <RotateCcw className="h-4 w-4" aria-hidden />
            Reload section
          </button>
          <Link href="/admin/dashboard" className="btn-secondary">
            Admin overview
          </Link>
        </>
      }
    />
  )
}
