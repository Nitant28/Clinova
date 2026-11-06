'use client'

import { AlertTriangle, FileText, Loader2, RotateCcw } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ui } from '@/components/ui/clinical-theme'
import type { ConsultantSummary } from '../summary'

const SOURCE_LABEL: Record<ConsultantSummary['source'], string> = {
  ai: 'Written from this report',
  template: 'Built from this report',
  doctor: 'Edited by you',
}

/**
 * The consultant summary in the report editor: always present, kept in step with the report, editable.
 * Saved with the report and shown in the patient's medical history.
 */
export default function ConsultantSummaryPanel({
  summary,
  stale,
  updating,
  disabled,
  onEdit,
  onRegenerate,
}: {
  summary: ConsultantSummary | null
  /** The doctor edited it and the report changed afterwards. */
  stale: boolean
  updating: boolean
  disabled?: boolean
  onEdit: (text: string) => void
  onRegenerate: () => void
}) {
  return (
    <section className={ui.panel} aria-labelledby="summary-title">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-inset ring-brand-100">
          <FileText className="h-[18px] w-[18px]" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h3 id="summary-title" className={ui.panelTitle}>
            Consultant summary
          </h3>
          <p className="text-[11px] text-muted">Overall summary of this visit — saved with the report and in the patient’s medical history.</p>
        </div>
        <span className="flex items-center gap-2 text-[11px] text-muted" role="status">
          {updating ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-600" aria-hidden />
              Updating…
            </>
          ) : summary ? (
            <span className={cn(ui.chip, summary.source === 'doctor' ? ui.chipDoctor : ui.chipNeutral)}>{SOURCE_LABEL[summary.source]}</span>
          ) : null}
        </span>
      </div>

      <textarea
        aria-labelledby="summary-title"
        data-testid="consultant-summary"
        className={cn(ui.textarea, 'min-h-[96px] text-sm')}
        maxLength={1200}
        disabled={disabled}
        placeholder="The summary appears here as the report is completed."
        value={summary?.text ?? ''}
        onChange={(e) => onEdit(e.target.value)}
      />

      {stale && (
        <p className="mt-2 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-inset ring-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          The report changed after you edited this summary — please review it, or rewrite it from the report.
        </p>
      )}
      {!disabled && (
        <div className="mt-2 flex justify-end">
          <button type="button" className={cn(ui.btnGhost, 'text-xs')} onClick={onRegenerate} disabled={updating}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            Rewrite from report
          </button>
        </div>
      )}
    </section>
  )
}
