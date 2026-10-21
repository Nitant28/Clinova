import { cn } from '@/lib/utils'
import { consultationStatusLabel } from '@/lib/clinical/consultation-state'

type Tone = 'green' | 'amber' | 'blue' | 'violet' | 'red' | 'gray'

function toneFor(status: string): Tone {
  const s = status.toUpperCase()
  if (s === 'COMPLETED' || s === 'SIGNED' || s === 'ACTIVE' || s === 'ACCEPTED') return 'green'
  if (s === 'CLINICAL_ENTRY' || s === 'DOCTOR_REVIEW' || s === 'WAITING' || s === 'PENDING') return 'amber'
  if (s === 'RECORDING' || s === 'PROCESSING') return 'blue'
  if (s === 'AI_REVIEW') return 'violet'
  if (s.includes('FAILED') || s === 'CANCELLED' || s === 'CONSENT_DECLINED' || s === 'EXPIRED' || s === 'SUSPENDED') return 'red'
  if (s === 'CREATED' || s === 'CONSENT_PENDING' || s === 'CONSENT_GRANTED') return 'blue'
  return 'gray'
}

const STYLES: Record<Tone, { pill: string; dot: string }> = {
  green: { pill: 'bg-emerald-50 text-emerald-700 ring-emerald-200/70', dot: 'bg-emerald-500' },
  amber: { pill: 'bg-amber-50 text-amber-800 ring-amber-200/70', dot: 'bg-amber-500' },
  blue: { pill: 'bg-brand-50 text-brand-700 ring-brand-200/70', dot: 'bg-brand-500' },
  violet: { pill: 'bg-violet-50 text-violet-700 ring-violet-200/70', dot: 'bg-violet-500' },
  red: { pill: 'bg-rose-50 text-rose-700 ring-rose-200/70', dot: 'bg-rose-500' },
  gray: { pill: 'bg-slate-50 text-slate-600 ring-slate-200', dot: 'bg-slate-400' },
}

/** Consultation / account status as a labelled pill (colour is never the only signal). */
export function StatusPill({ status, label, className }: { status: string | null | undefined; label?: string; className?: string }) {
  const value = status || 'draft'
  const tone = toneFor(value)
  const live = ['RECORDING', 'PROCESSING'].includes(value.toUpperCase())
  const text = label ?? (value === value.toUpperCase() || value === 'draft' ? consultationStatusLabel(value) : value.charAt(0).toUpperCase() + value.slice(1))
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset', STYLES[tone].pill, className)}>
      <span className="relative flex h-1.5 w-1.5">
        {live && <span className={cn('absolute inline-flex h-full w-full animate-ping rounded-full opacity-60', STYLES[tone].dot)} />}
        <span className={cn('relative inline-flex h-1.5 w-1.5 rounded-full', STYLES[tone].dot)} />
      </span>
      {text}
    </span>
  )
}
