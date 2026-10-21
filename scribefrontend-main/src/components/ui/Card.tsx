import * as React from 'react'
import { cn } from '@/lib/utils'

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  elevation?: 'none' | 'subtle' | 'floating'
  interactive?: boolean
}

export const Card = React.forwardRef<HTMLDivElement, CardProps>(
  ({ className, elevation = 'subtle', interactive, ...props }, ref) => {
    const elevations = {
      none: 'border border-line bg-white',
      subtle: 'border border-line bg-white shadow-card',
      floating: 'border border-line bg-white shadow-pop',
    }
    return <div ref={ref} className={cn('rounded-2xl', elevations[elevation], interactive && 'card-hover', className)} {...props} />
  },
)
Card.displayName = 'Card'

export function CardHeader({
  title,
  description,
  icon,
  action,
  className,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  icon?: React.ReactNode
  action?: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('card-header', className)}>
      <div className="flex min-w-0 items-start gap-3">
        {icon && (
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-inset ring-brand-100">
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <h2 className="card-title">{title}</h2>
          {description && <p className="card-subtitle">{description}</p>}
        </div>
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  )
}

export function CardBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('card-body', className)} {...props} />
}
