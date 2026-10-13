'use client'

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
  return (
    <div className="space-y-4">
      {visitReport && (
        <section className="card space-y-2 p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">Visit report</h2>
            {provider && (
              <span className="text-[11px] text-muted">{provider === 'gemini' ? 'Gemini clinical summary' : 'Structured from visit fields'}</span>
            )}
          </div>
          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-ink">{visitReport}</pre>
        </section>
      )}
      {professionalBrief && (
        <section className="card space-y-2 border-brand-100 bg-brand-50/40 p-5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-brand-800">Doctor professional brief</h2>
          <p className="text-[11px] text-muted">Reference only. Confirm against the signed note before changing treatment.</p>
          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-ink">{professionalBrief}</pre>
        </section>
      )}
    </div>
  )
}
