import { cn } from '@/lib/utils'

/** MediKiosk brand mark: a stylised sound-wave "M" inside a blue gradient tile. */
export function LogoMark({ className, size = 36 }: { className?: string; size?: number }) {
  return (
    <span
      className={cn('relative inline-flex shrink-0 items-center justify-center rounded-[10px] bg-brand-gradient shadow-brand-glow', className)}
      style={{ width: size, height: size }}
      aria-hidden
    >
      <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24" fill="none">
        <path d="M4 16V9.5M8 18V6M12 14.5V10M16 18V6M20 16V9.5" stroke="white" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
      <span className="pointer-events-none absolute inset-0 rounded-[10px] ring-1 ring-inset ring-white/20" />
    </span>
  )
}

export function Logo({ className, tone = 'dark', subtitle }: { className?: string; tone?: 'dark' | 'light'; subtitle?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark />
      <span className="flex flex-col leading-none">
        <span className={cn('font-display text-[17px] font-bold tracking-tight', tone === 'light' ? 'text-white' : 'text-ink')}>
          Medi<span className={tone === 'light' ? 'text-brand-200' : 'text-brand-600'}>Kiosk</span>
        </span>
        {subtitle && (
          <span className={cn('mt-1 text-[10px] font-semibold uppercase tracking-[0.16em]', tone === 'light' ? 'text-brand-200' : 'text-subtle')}>
            {subtitle}
          </span>
        )}
      </span>
    </span>
  )
}
