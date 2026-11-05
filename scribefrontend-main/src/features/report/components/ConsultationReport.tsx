'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertCircle, Check, ChevronDown, CircleDashed, Loader2, PenLine, RotateCcw, Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ui } from '@/components/ui/clinical-theme'
import { normalizeRegistrationNumber, REGISTRATION_PLACEHOLDER } from '@/features/auth/registration-number'
import { isValidStateTransition } from '@/lib/clinical/consultation-state'
import TranscriptView from '@/components/clinical/TranscriptView'
import ClinicalMediaPanel from '@/features/documents/components/ClinicalMediaPanel'
import FollowUpPanel from '@/features/followup/components/FollowUpPanel'
import type { ClinicalMediaItem } from '@/features/documents/components/MediaGallery'
import type { ConsultationState } from '@/types/database'
import SopReportEditor, { TranscriptHint, type AdministrativeInfo } from './SopReportEditor'
import { REQUIRED_LABELS, mergeDraft, missingRequired, type RequiredSection, type SopReport } from '../sop'
import { unresolvedHighAlerts } from '@/features/medications/safety/engine'
import type { SafetyResult } from '@/features/medications/safety/server'

type SaveState = 'idle' | 'saving' | 'saved' | 'error'

async function patchConsultation(id: string, body: Record<string, unknown>) {
  const res = await fetch(`/api/consultations/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(typeof json.error === 'string' ? json.error : `Request failed (${res.status})`) as Error & { code?: string; missing?: RequiredSection[] }
    err.code = json.code
    err.missing = Array.isArray(json.missing) ? json.missing : undefined
    throw err
  }
  return json as { consultation?: { status: ConsultationState } }
}

const EDITABLE_STATES: ConsultationState[] = ['CLINICAL_ENTRY', 'DOCTOR_REVIEW']

export default function ConsultationReport({
  consultationId,
  patientId,
  initialStatus,
  initialReport,
  transcript,
  aiConsent,
  admin,
  doctor,
  media,
}: {
  consultationId: string
  patientId: string
  initialStatus: ConsultationState
  initialReport: SopReport
  /** Stored transcript document, if the visit was recorded. */
  transcript: string | null
  aiConsent: boolean
  admin: AdministrativeInfo
  doctor: { userId: string; registrationNumber: string | null }
  media: ClinicalMediaItem[]
}) {
  const router = useRouter()
  const [report, setReport] = useState(initialReport)
  const reportRef = useRef(initialReport)
  const statusRef = useRef<ConsultationState>(initialStatus)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [error, setError] = useState<string | null>(null)
  // True from the first render when a draft is due, so nothing else starts an AI call before it.
  const [drafting, setDrafting] = useState(() => Boolean(transcript && aiConsent && initialReport.draft.status === 'none'))
  const [signing, setSigning] = useState(false)
  const [registration, setRegistration] = useState(doctor.registrationNumber ?? '')
  const [savedRegistration, setSavedRegistration] = useState(doctor.registrationNumber ?? '')
  const [regSaving, setRegSaving] = useState(false)
  // Once on file (sign-up or Settings) the number is shown, not asked for again; "Change" reopens the field.
  const [editingRegistration, setEditingRegistration] = useState(!doctor.registrationNumber)
  const [showTranscript, setShowTranscript] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const dirty = useRef(false)
  const queue = useRef<Promise<void>>(Promise.resolve())

  // ---- Live medication-safety check (re-run whenever the medicines or patient findings change) ----
  const [safety, setSafety] = useState<SafetyResult | null>(null)
  const [safetyChecking, setSafetyChecking] = useState(false)
  const [safetyError, setSafetyError] = useState<string | null>(null)
  const [safetyFor, setSafetyFor] = useState('')
  const safetyInput = useMemo(
    () =>
      JSON.stringify([
        report.no_medication ? [] : report.prescriptions.map((p) => [p.id, p.name, p.composition, p.route]),
        report.current_medications.map((m) => [m.text, m.status]),
        report.past_history.map((x) => x.text),
        report.examination.map((x) => x.text),
        report.diagnoses.map((x) => x.name),
        report.chief_complaints.map((x) => x.text),
        report.procedures.map((x) => x.text),
      ]),
    [report.no_medication, report.prescriptions, report.current_medications, report.past_history, report.examination, report.diagnoses, report.chief_complaints, report.procedures],
  )
  useEffect(() => {
    if (report.no_medication || !report.prescriptions.length) {
      setSafety(null)
      setSafetyError(null)
      setSafetyChecking(false)
      setSafetyFor(safetyInput)
      return
    }
    const controller = new AbortController()
    setSafetyChecking(true)
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/consultations/${consultationId}/medication-safety`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ report: reportRef.current }),
          signal: controller.signal,
        })
        const json = await res.json().catch(() => null)
        if (!res.ok || !json) throw new Error((json && json.error) || 'Medication safety check is unavailable.')
        setSafety(json as SafetyResult)
        setSafetyError(null)
        setSafetyFor(safetyInput)
      } catch (err) {
        if ((err as Error).name === 'AbortError') return
        setSafetyError('Medication safety check is unavailable right now.')
        setSafetyFor(safetyInput)
      } finally {
        if (!controller.signal.aborted) setSafetyChecking(false)
      }
    }, 450)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
    // reportRef carries the latest report; safetyInput decides when a re-check is needed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [safetyInput, consultationId])
  const safetyCurrent = safetyFor === safetyInput && !safetyChecking
  const unresolved = useMemo(() => (safety ? unresolvedHighAlerts(safety.alerts, report.safety_overrides) : []), [safety, report.safety_overrides])

  const missing = useMemo(() => missingRequired(report, savedRegistration, unresolved.length), [report, savedRegistration, unresolved.length])

  /** Serialised saves: each PATCH waits for the previous one, so edits can never land out of order. */
  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    if (!dirty.current) return queue.current
    dirty.current = false
    queue.current = queue.current.then(async () => {
      setSaveState('saving')
      const body: Record<string, unknown> = { report: reportRef.current }
      const status = statusRef.current
      if (!EDITABLE_STATES.includes(status) && isValidStateTransition(status, 'CLINICAL_ENTRY')) body.status = 'CLINICAL_ENTRY'
      try {
        const json = await patchConsultation(consultationId, body)
        if (json.consultation?.status) statusRef.current = json.consultation.status
        setSaveState(dirty.current ? 'saving' : 'saved')
      } catch (err) {
        dirty.current = true
        setSaveState('error')
        setError(err instanceof Error ? err.message : 'Could not save the report')
      }
    })
    return queue.current
  }, [consultationId])

  const update = useCallback(
    (next: SopReport) => {
      reportRef.current = next
      setReport(next)
      dirty.current = true
      setSaveState('saving')
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => void flush(), 700)
    },
    [flush],
  )

  // Never lose the last edits when the doctor navigates away.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty.current) {
        void flush()
        e.preventDefault()
      }
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [flush])

  const draft = useCallback(async () => {
    setDrafting(true)
    setError(null)
    try {
      const request = () => fetch(`/api/consultations/${consultationId}/report/draft`, { method: 'POST' })
      let res = await request()
      // A provider timeout or capacity error is usually momentary: retry once before asking the doctor.
      if (res.status === 503 || res.status === 504) res = await request()
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(typeof json.error === 'string' ? json.error : 'AI drafting is unavailable')
      update(mergeDraft(reportRef.current, json.report as SopReport))
    } catch (err) {
      update({ ...reportRef.current, draft: { status: 'failed', at: new Date().toISOString() } })
      setError(err instanceof Error ? err.message : 'AI drafting is unavailable')
    } finally {
      setDrafting(false)
    }
  }, [consultationId, update])

  // File the conversation under the SOP headings once, as soon as the report opens.
  const drafted = useRef(false)
  useEffect(() => {
    if (drafted.current) return
    drafted.current = true
    if (transcript && aiConsent && initialReport.draft.status === 'none') void draft()
    else if (initialReport.draft.status === 'none' && statusRef.current !== 'CLINICAL_ENTRY') {
      // Persist the check-in-seeded report and move the visit to clinical entry.
      dirty.current = true
      void flush()
    }
  }, [aiConsent, draft, flush, initialReport.draft.status, transcript])

  async function saveRegistration() {
    const reg = normalizeRegistrationNumber(registration, { required: true })
    if (reg.ok === false) {
      setError(reg.error)
      return
    }
    setRegSaving(true)
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ registrationNumber: reg.value }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(typeof json.error === 'string' ? json.error : 'Could not save your registration number. Try again.')
      const saved = json.profile?.registration_number ?? reg.value ?? ''
      setRegistration(saved)
      setSavedRegistration(saved)
      setEditingRegistration(false)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your registration number. Try again.')
    } finally {
      setRegSaving(false)
    }
  }

  async function sign() {
    if (signing || missing.length) return
    setSigning(true)
    setError(null)
    try {
      await flush()
      if (!EDITABLE_STATES.includes(statusRef.current)) {
        const moved = await patchConsultation(consultationId, { status: 'CLINICAL_ENTRY' })
        if (moved.consultation?.status) statusRef.current = moved.consultation.status
      }
      await patchConsultation(consultationId, { report: reportRef.current, status: 'COMPLETED' })
      dirty.current = false
      router.replace(`/consultations/${consultationId}`)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign the report')
      setSigning(false)
    }
  }

  const signOff = (
    <div className={cn('rounded-xl border p-4', missing.includes('signature') ? 'border-rose-200 bg-rose-50/30' : 'border-line bg-white')}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-ink">Doctor&apos;s signature &amp; registration number</h4>
        <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-rose-700 ring-1 ring-inset ring-rose-200">Required</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <p className={ui.label}>Signed by</p>
          <p className="font-display text-lg italic text-brand-800">{admin.consultant}</p>
        </div>
        <div>
          {editingRegistration ? (
            <>
              <label htmlFor="sop-reg" className={ui.label}>
                Medical registration number
              </label>
              <div className="flex gap-2">
                <input
                  id="sop-reg"
                  className={cn(ui.input, 'h-10 font-mono text-sm')}
                  value={registration}
                  maxLength={40}
                  placeholder={REGISTRATION_PLACEHOLDER}
                  onChange={(e) => setRegistration(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      void saveRegistration()
                    }
                  }}
                />
                <button type="button" className={ui.btnSecondary} onClick={saveRegistration} disabled={regSaving || !registration.trim()}>
                  {regSaving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : 'Save'}
                </button>
              </div>
              <p className="mt-1 text-[11px] text-muted">Saved to your profile once and printed on every report you sign.</p>
            </>
          ) : (
            <>
              <p className={ui.label}>Medical registration number</p>
              <p className="flex items-center gap-3">
                <span className="font-mono text-sm font-semibold text-ink" data-testid="registration-on-file">
                  {savedRegistration}
                </span>
                {!signing && (
                  <button type="button" className="text-xs font-semibold text-brand-700 hover:text-brand-900" onClick={() => setEditingRegistration(true)}>
                    Change
                  </button>
                )}
              </p>
              <p className="mt-1 text-[11px] text-muted">From your profile. Printed on every report you sign.</p>
            </>
          )}
        </div>
      </div>
    </div>
  )

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-4">
        {drafting ? (
          <p className={cn(ui.alertInfo, 'flex items-center gap-2')} role="status">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Filing the conversation under the report headings…
          </p>
        ) : (
          <TranscriptHint hasTranscript={Boolean(transcript)} aiUsed={report.draft.status === 'ai'} />
        )}
        {error && (
          <div className={cn(ui.alertError, 'flex items-start justify-between gap-3')} role="alert">
            <span className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              {error}
            </span>
            <button type="button" className="shrink-0 text-xs font-semibold" onClick={() => setError(null)}>
              Dismiss
            </button>
          </div>
        )}
        <SopReportEditor
          report={report}
          onChange={update}
          patientId={patientId}
          admin={admin}
          missing={missing}
          disabled={signing}
          signOff={signOff}
          safety={{ result: safety, checking: safetyChecking, error: safetyError, unresolved: unresolved.length }}
        />
      </div>

      <aside className="space-y-4 xl:sticky xl:top-24 xl:self-start">
        <section className={ui.panel} aria-labelledby="sign-title">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="sign-title" className={ui.panelTitle}>
              Ready to sign
            </h2>
            <span className="text-[11px] text-muted" role="status">
              {saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'All changes saved' : saveState === 'error' ? 'Not saved' : ''}
            </span>
          </div>
          <ul className="space-y-1.5 text-sm">
            {(Object.keys(REQUIRED_LABELS) as RequiredSection[]).map((key) => {
              const done = !missing.includes(key)
              return (
                <li key={key} className={cn('flex items-center gap-2', done ? 'text-ink' : 'text-rose-700')}>
                  {done ? <Check className="h-4 w-4 text-emerald-600" aria-hidden /> : <CircleDashed className="h-4 w-4" aria-hidden />}
                  {REQUIRED_LABELS[key]}
                </li>
              )
            })}
          </ul>
          <button type="button" className="btn-success mt-4 w-full" onClick={sign} disabled={signing || drafting || missing.length > 0 || !safetyCurrent}>
            {signing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <PenLine className="h-4 w-4" aria-hidden />}
            {signing ? 'Signing…' : 'Sign report'}
          </button>
          <p className="mt-2 text-[11px] leading-relaxed text-muted">Signing locks the record. You can then send it to the patient.</p>
          {transcript && aiConsent && (
            <button type="button" className={cn(ui.btnGhost, 'mt-2 w-full')} onClick={draft} disabled={drafting || signing}>
              {drafting ? <Sparkles className="h-4 w-4" aria-hidden /> : <RotateCcw className="h-4 w-4" aria-hidden />}
              Re-file from conversation
            </button>
          )}
        </section>

        {transcript && (
          <section className={ui.panel}>
            <button type="button" className="flex w-full items-center justify-between" onClick={() => setShowTranscript((v) => !v)} aria-expanded={showTranscript}>
              <h2 className={ui.panelTitle}>Conversation transcript</h2>
              <ChevronDown className={cn('h-4 w-4 text-muted transition', showTranscript && 'rotate-180')} aria-hidden />
            </button>
            {showTranscript && (
              <div className={cn(ui.inset, 'mt-3 max-h-96 overflow-y-auto p-3 text-xs')}>
                <TranscriptView transcript={transcript} />
              </div>
            )}
          </section>
        )}

        {transcript && aiConsent && (
          <section className={ui.panel}>
            <h2 className={cn(ui.panelTitle, 'mb-3')}>Questions to ask</h2>
            {/* Loaded after the report draft so the two AI calls do not compete. */}
            {drafting ? (
              <div className="skeleton h-24 rounded-xl" aria-label="Waiting for the report draft" />
            ) : (
              <FollowUpPanel consultationId={consultationId} verified={[]} disabled={signing} />
            )}
          </section>
        )}

        <section className={ui.panel}>
          <h2 className={cn(ui.panelTitle, 'mb-3')}>Photos &amp; videos</h2>
          <ClinicalMediaPanel patientId={patientId} consultationId={consultationId} initialMedia={media} />
        </section>
      </aside>
    </div>
  )
}
