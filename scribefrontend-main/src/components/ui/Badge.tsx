import * as React from 'react'
import { cn } from '@/lib/utils'

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'green' | 'amber' | 'blue' | 'gray' | 'red' | 'brand' | 'violet'
  dot?: boolean
}

const VARIANTS = {
  green: 'badge-green',
  amber: 'badge-amber',
  blue: 'badge-blue',
  brand: 'badge-blue',
  gray: 'badge-gray',
  red: 'badge-red',
  violet: 'badge-violet',
}

const DOTS = {
  green: 'bg-emerald-500',
  amber: 'bg-amber-500',
  blue: 'bg-brand-500',
  brand: 'bg-brand-500',
  gray: 'bg-slate-400',
  red: 'bg-rose-500',
  violet: 'bg-violet-500',
}

export const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(({ className, variant = 'gray', dot, children, ...props }, ref) => (
  <span ref={ref} className={cn(VARIANTS[variant], className)} {...props}>
    {dot && <span className={cn('h-1.5 w-1.5 rounded-full', DOTS[variant])} aria-hidden />}
    {children}
  </span>
))
Badge.displayName = 'Badge'
