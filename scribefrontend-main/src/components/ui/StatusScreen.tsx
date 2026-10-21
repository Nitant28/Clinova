import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Logo } from '@/components/ui/Logo'

const TONES = {
  brand: 'bg-brand-50 text-brand-600 ring-brand-50/70',
  danger: 'bg-rose-50 text-rose-600 ring-rose-50/70',
} as const

/** Centered full-page (or in-shell) message for 404s, errors and dead ends. */
export function StatusScreen({
  icon: Icon,
  tone = 'brand',
  code,
  title,
  description,
  actions,
  fullPage = true,
}: {
  icon: LucideIcon
  tone?: keyof typeof TONES
  code?: string
  title: string
  description: ReactNode
  actions?: ReactNode
  fullPage?: boolean
}) {
  const body = (
    <div className="mx-auto max-w-md animate-fade-in-up text-center">
      <span className={cn('mx-auto flex h-16 w-16 items-center justify-center rounded-2xl ring-8', TONES[tone])}>
        <Icon className="h-7 w-7" aria-hidden />
      </span>
      {code && <p className="mt-6 font-mono text-xs font-semibold uppercase tracking-[0.2em] text-brand-600">{code}</p>}
      <h1 className={cn('font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl', code ? 'mt-2' : 'mt-6')}>{title}</h1>
      <p className="mt-3 text-sm leading-relaxed text-muted">{description}</p>
      {actions && <div className="mt-8 flex flex-wrap items-center justify-center gap-3">{actions}</div>}
    </div>
  )

  if (!fullPage) return <div className="px-4 py-16">{body}</div>

  return (
    <div className="flex min-h-screen flex-col bg-canvas bg-hero-mesh">
      <header className="px-6 py-5 sm:px-10">
        <Logo />
      </header>
      <main className="flex flex-1 items-center justify-center px-4 pb-24">{body}</main>
    </div>
  )
}
