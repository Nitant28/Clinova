import { cn } from '@/lib/utils'

const PALETTE = [
  'bg-brand-100 text-brand-700',
  'bg-sky-100 text-sky-700',
  'bg-indigo-100 text-indigo-700',
  'bg-violet-100 text-violet-700',
  'bg-cyan-100 text-cyan-700',
  'bg-blue-100 text-blue-700',
]

export function initialsOf(name: string | null | undefined): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}

/** Deterministic colour per name so the same person keeps the same avatar. */
export function Avatar({ name, initials, size = 'md', className }: { name?: string | null; initials?: string; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const label = initials || initialsOf(name)
  let hash = 0
  for (const ch of name || label) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  const sizes = { sm: 'h-7 w-7 text-[10px]', md: 'h-9 w-9 text-xs', lg: 'h-12 w-12 text-sm' }
  return (
    <span className={cn('inline-flex shrink-0 items-center justify-center rounded-full font-semibold ring-2 ring-white', PALETTE[hash % PALETTE.length], sizes[size], className)} aria-hidden>
      {label}
    </span>
  )
}
