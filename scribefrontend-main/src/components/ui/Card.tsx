import * as React from 'react'

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  elevation?: 'none' | 'subtle' | 'floating'
}

export const Card = React.forwardRef<HTMLDivElement, CardProps>(
  ({ className = '', elevation = 'subtle', ...props }, ref) => {
    const elevations = {
      none: 'border border-line bg-white',
      subtle: 'border border-line bg-white shadow-card',
      floating: 'border border-line bg-white shadow-soft',
    }

    const classes = `rounded-2xl ${elevations[elevation]} ${className}`

    return (
      <div ref={ref} className={classes} {...props} />
    )
  }
)
Card.displayName = 'Card'
