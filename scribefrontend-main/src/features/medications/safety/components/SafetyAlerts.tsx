'use client'

import { AlertOctagon, AlertTriangle, CheckCircle2, Info, Loader2, ShieldCheck } from 'lucide-react'
import { cn } from '@/lib/utils'
import { MIN_OVERRIDE_REASON, type SafetyAlert, type SafetyOverride } from '../engine'
import type { SafetyResult } from '../server'

/** The medicine card an alert is shown on: the later prescription involved (usually the one just added). */
export function anchorOf(alert: SafetyAlert, result: SafetyResult): string | null {
  const rx = new Set(result.drugs.filter((d) => d.origin === 'prescription').map((d) => d.key))
  const keys = alert.drugs.filter((k) => rx.has(k))
  return keys.length ? keys[keys.length - 1] : null
}

export function alertsForItem(result: SafetyResult | null, itemId: string): SafetyAlert[] {
  return result ? result.alerts.filter((a) => anchorOf(a, result) === itemId) : []
}

const labelName = (result: SafetyResult, key: string) => result.drugs.find((d) => d.key === key)?.label ?? key

function involved(alert: SafetyAlert, result: SafetyResult) {
  const others = alert.drugs.map((k) => labelName(result, k))
  return others.length > 1 ? others.join(' + ') : null
}

/** One medicine's alerts: HIGH needs a written justification, MEDIUM is an inline banner, LOW is a quiet note. */
export function ItemSafetyAlerts({
  itemId,
  result,
  overrides,
  onJustify,
  disabled,
}: {
  itemId: string
  result: SafetyResult | null
  overrides: SafetyOverride[]
  onJustify: (alert: SafetyAlert, reason: string) => void
  disabled?: boolean
}) {
  if (!result) return null
  const alerts = alertsForItem(result, itemId)
  const drug = result.drugs.find((d) => d.key === itemId)
  const unrecognised = drug && drug.substances.length === 0
  if (!alerts.length && !unrecognised) return null
  const high = alerts.filter((a) => a.severity === 'HIGH')
  const medium = alerts.filter((a) => a.severity === 'MEDIUM')
  const low = alerts.filter((a) => a.severity === 'LOW')

  return (
    <div className="mt-2.5 space-y-2" data-testid={`safety-${itemId}`}>
      {high.map((a) => {
        const reason = overrides.find((o) => o.alert_id === a.id)?.reason ?? ''
        const justified = reason.trim().length >= MIN_OVERRIDE_REASON
        return (
          <div key={a.id} role="alert" className={cn('rounded-xl border p-3', justified ? 'border-rose-200 bg-white' : 'border-rose-300 bg-rose-50')}>
            <p className="flex items-start gap-2 text-sm font-semibold text-rose-800">
              <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>
                High risk · {a.title}
                {involved(a, result) && a.kind !== 'interaction' && <span className="font-normal text-rose-700"> ({involved(a, result)})</span>}
              </span>
            </p>
            <p className="mt-1 pl-6 text-xs text-rose-900">{a.risk}</p>
            <p className="mt-0.5 pl-6 text-xs font-medium text-rose-900">{a.action}</p>
            {a.evidence && <p className="mt-0.5 pl-6 text-[11px] italic text-rose-700/80">Recorded: “{a.evidence}”</p>}
            <div className="mt-2 pl-6">
              <label className="block text-[11px] font-semibold text-rose-800" htmlFor={`justify-${a.id}`}>
                Change or remove this medicine, or record your clinical justification to prescribe it
              </label>
              <textarea
                id={`justify-${a.id}`}
                className="mt-1 w-full rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs text-ink focus:border-rose-400 focus:outline-none focus:ring-2 focus:ring-rose-200"
                rows={2}
                maxLength={400}
                disabled={disabled}
                placeholder={`Clinical justification (at least ${MIN_OVERRIDE_REASON} characters)`}
                value={reason}
                onChange={(e) => onJustify(a, e.target.value)}
              />
              <p className={cn('mt-0.5 flex items-center gap-1 text-[11px]', justified ? 'text-emerald-700' : 'text-rose-700')}>
                {justified ? <CheckCircle2 className="h-3 w-3" aria-hidden /> : null}
                {justified ? 'Justification recorded — it will appear on the signed report.' : 'Signing is blocked until this is resolved.'}
              </p>
            </div>
          </div>
        )
      })}
      {medium.map((a) => (
        <div key={a.id} className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <p className="flex items-start gap-2 font-semibold">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>
              Caution · {a.title}
              {a.source === 'label' && <span className="ml-1 font-normal text-amber-800">(FDA label)</span>}
            </span>
          </p>
          <p className="mt-0.5 pl-5">{a.risk}</p>
          <p className="pl-5 font-medium">{a.action}</p>
          {a.evidence && <p className="mt-0.5 pl-5 text-[11px] italic text-amber-800/80">“{a.evidence}”</p>}
        </div>
      ))}
      {low.length > 0 && (
        <details className="group rounded-lg text-[11px] text-sky-900">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 font-medium ring-1 ring-inset ring-sky-200 hover:bg-sky-100">
            <Info className="h-3 w-3" aria-hidden />
            {low.length} prescribing note{low.length === 1 ? '' : 's'}
          </summary>
          <ul className="mt-1.5 space-y-1 rounded-lg border border-sky-100 bg-sky-50/60 p-2.5">
            {low.map((a) => (
              <li key={a.id}>
                <span className="font-semibold">{a.title}:</span> {a.risk} {a.action !== 'Note for prescribing and counselling.' && <span className="font-medium">{a.action}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
      {unrecognised && (
        <p className="text-[11px] text-muted">Ingredients not recognised — interactions for this medicine cannot be checked automatically. Pick it from the catalogue if possible.</p>
      )}
    </div>
  )
}

/** One line above the prescription: what was checked and what needs attention. */
export function SafetySummary({
  result,
  checking,
  error,
  unresolved,
}: {
  result: SafetyResult | null
  checking: boolean
  error: string | null
  unresolved: number
}) {
  if (error) {
    return (
      <p className="mb-3 flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-inset ring-amber-200" role="status">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
        {error} The check runs again when signing.
      </p>
    )
  }
  if (!result) {
    return checking ? (
      <p className="mb-3 flex items-center gap-2 text-xs text-muted" role="status">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        Checking medicines…
      </p>
    ) : null
  }
  const counts = { HIGH: 0, MEDIUM: 0, LOW: 0 }
  result.alerts.forEach((a) => counts[a.severity]++)
  const checkedAgainst = `Reference ${result.version}${result.labels === 'ok' || result.labels === 'partial' ? ' + FDA labels' : ''}`
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-surface-raised px-3 py-2 text-xs ring-1 ring-inset ring-line" role="status">
      <span className="flex items-center gap-1.5 font-semibold text-ink">
        {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-600" aria-hidden /> : <ShieldCheck className="h-3.5 w-3.5 text-brand-600" aria-hidden />}
        Medication safety
      </span>
      {counts.HIGH + counts.MEDIUM + counts.LOW === 0 ? (
        <span className="text-emerald-700">No interactions or contraindications found</span>
      ) : (
        <span className="text-ink-soft">
          {counts.HIGH > 0 && <span className="font-semibold text-rose-700">{counts.HIGH} high</span>}
          {counts.HIGH > 0 && (counts.MEDIUM || counts.LOW) ? ' · ' : ''}
          {counts.MEDIUM > 0 && <span className="font-semibold text-amber-700">{counts.MEDIUM} caution</span>}
          {counts.MEDIUM > 0 && counts.LOW ? ' · ' : ''}
          {counts.LOW > 0 && <span className="text-sky-800">{counts.LOW} note{counts.LOW === 1 ? '' : 's'}</span>}
          {unresolved > 0 && <span className="ml-1 text-rose-700">— {unresolved} need{unresolved === 1 ? 's' : ''} your decision</span>}
        </span>
      )}
      <span className="ml-auto text-[10px] text-subtle">
        {checkedAgainst}
        {result.labels === 'unavailable' && ' · FDA label service unreachable'}
      </span>
    </div>
  )
}
