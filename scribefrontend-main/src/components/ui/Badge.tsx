import * as React from 'react'

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'green' | 'amber' | 'blue' | 'gray' | 'red' | 'brand'
}

export const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(
  ({ className = '', variant = 'gray', ...props }, ref) => {
    const variants = {
      green: 'bg-brand-50 text-brand-800 ring-brand-100', // using brand for success green based on UI direction
      amber: 'bg-amber-50 text-amber-800 ring-amber-100',
      blue: 'bg-sky-50 text-sky-800 ring-sky-100',
      gray: 'bg-gray-50 text-muted ring-line',
      red: 'bg-red-50 text-red-700 ring-red-100',
      brand: 'bg-brand-50 text-brand-800 ring-brand-100',
    }

    const classes = `inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${variants[variant]} ${className}`

    return (
      <span ref={ref} className={classes} {...props} />
    )
  }
)
Badge.displayName = 'Badge'
