import * as React from 'react'
import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface StatCardProps {
  label: string
  value: string | number
  subtext?: string
  subtitle?: string
  icon?: React.ReactNode
  tone?: 'blue' | 'green' | 'amber' | 'violet' | 'rose'
  href?: string
}

const TONES = {
  blue: 'bg-brand-50 text-brand-600 ring-brand-100',
  green: 'bg-emerald-50 text-emerald-600 ring-emerald-100',
  amber: 'bg-amber-50 text-amber-600 ring-amber-100',
  violet: 'bg-violet-50 text-violet-600 ring-violet-100',
  rose: 'bg-rose-50 text-rose-600 ring-rose-100',
}

export function StatCard({ label, value, subtext, subtitle, icon, tone = 'blue', href }: StatCardProps) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="text-[13px] font-medium text-muted">{label}</p>
        {icon && <span className={cn('flex h-9 w-9 items-center justify-center rounded-xl ring-1 ring-inset', TONES[tone])}>{icon}</span>}
      </div>
      <p className="mt-3 font-display text-[30px] font-semibold leading-none tracking-tight text-ink tabular-nums">{value}</p>
      {(subtext || subtitle) && (
        <p className="mt-3 flex items-center gap-1 text-xs text-muted">
          {subtext || subtitle}
          {href && <ArrowUpRight className="h-3.5 w-3.5 text-subtle transition group-hover:text-brand-600" aria-hidden />}
        </p>
      )}
    </>
  )
  const className = 'group relative overflow-hidden rounded-2xl border border-line bg-white p-5 shadow-card'
  return href ? (
    <Link href={href} className={cn(className, 'card-hover focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/15')}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  )
}
