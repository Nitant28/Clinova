'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ui } from '@/components/ui/clinical-theme'
import { cn } from '@/lib/utils'
import type { FollowUpItem, FollowUpMeta } from '@/types/database'

type Verified = Array<{ symptom_id: string; details: Record<string, string | null> }>

type Status =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'generating' }
  | { kind: 'error'; code: string; message: string }

const GAP_LABELS: Record<string, string> = {
  onset_duration: 'Onset / duration',
  laterality_site: 'Side / site',
  severity_progression: 'Severity / progression',
  character: 'Character',
  associated_symptoms: 'Associated symptoms',
  aggravating_relieving: 'Aggravating / relieving',
  prior_treatment: 'Prior treatment',
  current_medications: 'Current medications',
  allergies: 'Allergies',
  past_history: 'Past history',
  red_flags: 'Red flags',
  other: 'Other',
}

export default function FollowUpPanel({
  consultationId,
  region,
  verified,
  disabled,
  autoGenerate = true,
  onItemsChange,
}: {
  consultationId: string
  region: 'ear' | 'nose' | 'throat' | null
  verified: Verified
  disabled?: boolean
  autoGenerate?: boolean
  onItemsChange?: (items: FollowUpItem[]) => void
}) {
  const [items, setItems] = useState<FollowUpItem[]>([])
  const [meta, setMeta] = useState<FollowUpMeta | null>(null)
  const [cached, setCached] = useState(false)
  const [status, setStatus] = useState<Status>({ kind: 'loading' })
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState<Record<string, boolean>>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const inFlight = useRef(false)
  const onItemsChangeRef = useRef(onItemsChange)
  onItemsChangeRef.current = onItemsChange

  const apply = useCallback((json: { items?: FollowUpItem[]; meta?: FollowUpMeta | null; cached?: boolean }) => {
    const next = Array.isArray(json.items) ? json.items : []
    setItems(next)
    setMeta(json.meta ?? null)
    setCached(Boolean(json.cached))
    setDrafts((prev) => {
      const out: Record<string, string> = {}
      for (const item of next) out[item.id] = prev[item.id] ?? item.answer ?? ''
      return out
    })
    onItemsChangeRef.current?.(next)
  }, [])

  const generate = useCallback(
    async (force = false) => {
      if (inFlight.current || !region) return
      inFlight.current = true
      setStatus({ kind: 'generating' })
      try {
        const res = await fetch(`/api/consultations/${consultationId}/follow-up`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ region, verified, force }),
        })
        const json = await res.json().catch(() => ({}))
        if (json.items) apply(json)
        if (!res.ok) {
          setStatus({ kind: 'error', code: json.code || 'error', message: json.error || 'Could not generate follow-up questions' })
        } else {
          setStatus({ kind: 'idle' })
        }
      } catch {
        setStatus({ kind: 'error', code: 'network', message: 'Could not reach the server. Check the connection and retry.' })
      } finally {
        inFlight.current = false
      }
    },
    [apply, consultationId, region, verified],
  )

  // Load stored questions once; then generate (the server reuses them if inputs are unchanged).
  const didInit = useRef(false)
  useEffect(() => {
    if (didInit.current) return
    didInit.current = true
    ;(async () => {
      try {
        const res = await fetch(`/api/consultations/${consultationId}/follow-up`)
        const json = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(json.error || 'Could not load follow-up questions')
        apply(json)
        setStatus({ kind: 'idle' })
        if (autoGenerate && !disabled && !json.locked) await generate(false)
      } catch (err) {
        setStatus({ kind: 'error', code: 'load', message: err instanceof Error ? err.message : 'Could not load follow-up questions' })
      }
    })()
  }, [apply, autoGenerate, consultationId, disabled, generate])

  async function saveAnswer(item: FollowUpItem) {
    setSaving((s) => ({ ...s, [item.id]: true }))
    setSaveError(null)
    try {
      const res = await fetch(`/api/consultations/${consultationId}/follow-up`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questionId: item.id, answer: drafts[item.id] ?? '' }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Could not save the answer')
      apply(json)
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save the answer')
    } finally {
      setSaving((s) => ({ ...s, [item.id]: false }))
    }
  }

  const unanswered = items.filter((i) => !i.answer)
  const answered = items.filter((i) => i.answer)
  const busy = status.kind === 'generating' || status.kind === 'loading'

  return (
    <section className={ui.panel} aria-labelledby="followup-title" aria-busy={busy}>
      <div className={ui.panelHeader}>
        <div>
          <h2 id="followup-title" className={ui.panelTitle}>
            Follow-up questions from this consultation
          </h2>
          <p className="mt-1 text-xs text-muted">
            Drafted by AI from the saved transcript and confirmed history. Ask what is clinically relevant; record the
            patient&apos;s answers yourself.
          </p>
        </div>
        {!disabled && (
          <button type="button" className={ui.btnSecondary} onClick={() => generate(false)} disabled={busy || !region}>
            {status.kind === 'generating' ? 'Analysing transcript…' : answered.length ? 'Update after answers' : 'Refresh'}
          </button>
        )}
      </div>

      {!region && <p className={ui.alertWarn}>Select the anatomical region first.</p>}

      {status.kind === 'loading' && <SkeletonRows />}
      {status.kind === 'generating' && items.length === 0 && <SkeletonRows />}

      {status.kind === 'error' && (
        <div className={cn(status.code === 'no_transcript' ? ui.alertInfo : ui.alertError, 'mb-3')} role="alert">
          <p>{status.message}</p>
          {status.code !== 'no_transcript' && status.code !== 'consent_required' && !disabled && (
            <button type="button" className={cn(ui.btnGhost, 'mt-2')} onClick={() => generate(false)}>
              Retry
            </button>
          )}
        </div>
      )}
      {saveError && (
        <p className={cn(ui.alertError, 'mb-3')} role="alert">
          {saveError}
        </p>
      )}

      {meta && (
        <p className="mb-3 text-[11px] text-muted">
          {cached ? 'Unchanged inputs — showing the questions already generated' : 'Generated'} ·{' '}
          {new Date(meta.generated_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })} · {meta.provider}
          {meta.model ? ` (${meta.model})` : ''}
        </p>
      )}

      {meta && meta.gaps.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-1.5" aria-label="Information gaps identified">
          {meta.gaps.map((gap, i) => (
            <span key={`${gap.category}-${i}`} className={cn(ui.chip, ui.chipNeutral)} title={gap.description}>
              Gap: {GAP_LABELS[gap.category] ?? gap.category}
            </span>
          ))}
        </div>
      )}

      {status.kind !== 'loading' && items.length === 0 && status.kind !== 'error' && status.kind !== 'generating' && (
        <p className="text-xs text-muted">
          No open questions — the transcript and confirmed history did not leave gaps the AI could identify. Use your
          own clinical judgement.
        </p>
      )}

      <ol className="space-y-3">
        {[...unanswered, ...answered].map((item) => (
          <li key={item.id} className="rounded-xl border border-line bg-surface-raised p-3.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={cn(ui.chip, ui.chipAi)}>AI-suggested question</span>
              <span className={cn(ui.chip, ui.chipNeutral)}>{GAP_LABELS[item.gap] ?? item.gap}</span>
              {item.answer && <span className={cn(ui.chip, ui.chipDoctor)}>Doctor-recorded answer</span>}
            </div>
            <p className="mt-2 text-sm font-medium text-ink">{item.text}</p>
            <p className="mt-1 text-[11px] text-muted">Why: {item.rationale}</p>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <label className="sr-only" htmlFor={`fu-${item.id}`}>
                Answer to: {item.text}
              </label>
              <textarea
                id={`fu-${item.id}`}
                rows={2}
                className={ui.textarea}
                value={drafts[item.id] ?? ''}
                disabled={disabled || saving[item.id]}
                placeholder="Patient's answer, as you heard it"
                onChange={(e) => setDrafts((d) => ({ ...d, [item.id]: e.target.value }))}
              />
              {!disabled && (
                <button
                  type="button"
                  className={cn(ui.btnPrimary, 'shrink-0 self-start')}
                  disabled={saving[item.id] || (drafts[item.id] ?? '') === (item.answer ?? '')}
                  onClick={() => saveAnswer(item)}
                >
                  {saving[item.id] ? 'Saving…' : item.answer ? 'Update' : 'Save answer'}
                </button>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}

function SkeletonRows() {
  return (
    <div className="space-y-2" aria-hidden>
      {[0, 1, 2].map((i) => (
        <div key={i} className="skeleton h-16 rounded-xl" />
      ))}
    </div>
  )
}
