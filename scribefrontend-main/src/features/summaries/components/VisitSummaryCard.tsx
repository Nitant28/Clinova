'use client'

import { ui } from '@/components/ui/clinical-theme'
import { cn } from '@/lib/utils'

export function VisitSummaryCard({
  visitReport,
  professionalBrief,
  provider,
}: {
  visitReport?: string | null
  professionalBrief?: string | null
  provider?: string | null
}) {
  if (!visitReport && !professionalBrief) return null
  const isAi = provider && provider !== 'structured'
  return (
    <div className="space-y-4">
      {visitReport && (
        <section className={cn(ui.panel, 'space-y-2')}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className={ui.panelTitle}>Visit report</h2>
            <span className={cn(ui.chip, isAi ? ui.chipAi : ui.chipNeutral)}>
              {isAi ? `AI draft (${provider}) — verify` : 'Structured from visit fields (no AI)'}
            </span>
          </div>
          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-ink-soft">{visitReport}</pre>
        </section>
      )}
      {professionalBrief && (
        <section className={cn(ui.panel, 'space-y-2 border-brand-200')}>
          <h2 className={ui.panelTitle}>Doctor brief</h2>
          <p className="text-[11px] text-muted">Reference only. Confirm against the signed note before changing treatment.</p>
          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-ink-soft">{professionalBrief}</pre>
        </section>
      )}
    </div>
  )
}
