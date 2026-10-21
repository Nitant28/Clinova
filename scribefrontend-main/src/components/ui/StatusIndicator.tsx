import * as React from 'react'
import { StatusPill } from './StatusPill'

export interface StatusIndicatorProps extends React.HTMLAttributes<HTMLSpanElement> {
  status: string
  pulse?: boolean
  showLabel?: boolean
}

/** Back-compat wrapper: dot-only by default, labelled pill when showLabel is set. */
export const StatusIndicator = React.forwardRef<HTMLSpanElement, StatusIndicatorProps>(
  ({ className = '', status, pulse = false, showLabel = false, ...props }, ref) => {
    if (showLabel) return <StatusPill status={status} className={className} />
    const s = String(status || '').toLowerCase()
    const color =
      s === 'active' || s === 'completed' || s === 'signed'
        ? 'bg-emerald-500'
        : s === 'waiting' || s === 'doctor_review' || s === 'clinical_entry'
          ? 'bg-amber-500'
          : s === 'progress' || s === 'processing' || s === 'recording'
            ? 'bg-brand-500'
            : s === 'error' || s === 'cancelled' || s === 'offline' || s.includes('failed')
              ? 'bg-rose-500'
              : 'bg-slate-400'
    const animate = pulse || s === 'recording' || s === 'processing'
    return (
      <span className={`relative inline-flex h-2 w-2 ${className}`} ref={ref} {...props}>
        {animate && <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 ${color}`} />}
        <span className={`relative inline-flex h-2 w-2 rounded-full ${color}`} />
      </span>
    )
  },
)
StatusIndicator.displayName = 'StatusIndicator'
