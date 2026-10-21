'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { RefreshCw } from 'lucide-react'

/**
 * Refreshes server data while the tab is visible (no polling in background tabs) and immediately
 * when the doctor returns to the tab. Previous version re-ran every query every 5 s regardless.
 */
export function QueueLiveRefresher({ intervalMs = 20000 }: { intervalMs?: number }) {
  const router = useRouter()
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)

  useEffect(() => {
    setUpdatedAt(new Date())
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      router.refresh()
      setUpdatedAt(new Date())
    }
    const timer = setInterval(refresh, intervalMs)
    const onVisible = () => document.visibilityState === 'visible' && refresh()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [router, intervalMs])

  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted" aria-live="polite">
      <span className="relative flex h-2 w-2">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
      </span>
      Live
      {updatedAt && (
        <span className="inline-flex items-center gap-1 text-subtle">
          <RefreshCw className="h-3 w-3" aria-hidden />
          {updatedAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
        </span>
      )}
    </span>
  )
}
