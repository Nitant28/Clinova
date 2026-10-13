import * as React from 'react'

export type StatusType =
  | 'active'
  | 'waiting'
  | 'progress'
  | 'offline'
  | 'error'
  | 'DOCTOR_REVIEW'
  | 'AI_REVIEW'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'CONSENT_GRANTED'
  | 'CREATED'
  | 'RECORDING'
  | 'CANCELLED'
  | 'SIGNED'
  | string

export interface StatusIndicatorProps extends React.HTMLAttributes<HTMLSpanElement> {
  status: StatusType
  pulse?: boolean
  showLabel?: boolean
}

export const StatusIndicator = React.forwardRef<HTMLSpanElement, StatusIndicatorProps>(
  ({ className = '', status, pulse = false, showLabel = false, ...props }, ref) => {
    const s = String(status || '').toLowerCase()

    let colorClass = 'bg-slate-400'
    let formattedLabel = status

    if (s === 'active' || s === 'completed' || s === 'signed') {
      colorClass = 'bg-emerald-500'
      formattedLabel = s === 'active' ? 'Active' : s === 'signed' ? 'Signed' : 'Completed'
    } else if (s === 'waiting' || s === 'doctor_review' || s === 'ai_review') {
      colorClass = 'bg-amber-500'
      formattedLabel = s === 'doctor_review' ? 'Doctor Review' : s === 'ai_review' ? 'AI Review' : 'Waiting'
    } else if (s === 'progress' || s === 'processing' || s === 'recording') {
      colorClass = 'bg-blue-500'
      formattedLabel = s === 'recording' ? 'Recording' : 'Processing'
    } else if (s === 'consent_granted' || s === 'created') {
      colorClass = 'bg-cyan-500'
      formattedLabel = s === 'consent_granted' ? 'Consent Granted' : 'Created'
    } else if (s === 'error' || s === 'cancelled' || s === 'offline') {
      colorClass = 'bg-rose-500'
      formattedLabel = s === 'cancelled' ? 'Cancelled' : s === 'offline' ? 'Offline' : 'Error'
    }

    return (
      <span className={`inline-flex items-center gap-2 ${className}`} ref={ref} {...props}>
        <span className="relative flex h-2 w-2">
          {(pulse || s === 'recording' || s === 'processing') && (
            <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${colorClass}`}></span>
          )}
          <span className={`relative inline-flex rounded-full h-2 w-2 ${colorClass}`}></span>
        </span>
        {showLabel && <span className="text-xs font-medium text-slate-300">{formattedLabel}</span>}
      </span>
    )
  }
)
StatusIndicator.displayName = 'StatusIndicator'
