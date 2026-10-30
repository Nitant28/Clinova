'use client'

import { useEffect, useId, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  FileText,
  Loader2,
  Mic,
  Pause,
  Pill,
  Play,
  RotateCcw,
  Search,
  ShieldCheck,
  Square,
  Stethoscope,
  UserPlus,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { ui } from '@/components/ui/clinical-theme'
import { useAudioRecorder } from '@/features/voice/hooks/useAudioRecorder'
import TranscriptView from '@/components/clinical/TranscriptView'
import ClinicalMediaPanel from '@/features/documents/components/ClinicalMediaPanel'
import TermsDialog from '@/features/consent/components/TermsDialog'
import DobField from '@/components/forms/DobField'
import ConsultationReport from '@/features/report/components/ConsultationReport'
import ConditionsCombobox from '@/features/intake/components/ConditionsCombobox'
import { parseReport } from '@/features/report/sop'
import { reportFromIntake } from '@/features/report/extraction'
import type { ClinicalMediaItem } from '@/features/documents/components/MediaGallery'
import type { WizardPatient } from '@/features/encounters/server/consultation-context'
import { formatPatientAge, validateDateOfBirth } from '@/lib/clinical/age'
import type { ConsentType, ConsultationState } from '@/types/database'

const STEPS = [
  { key: 'patient', label: 'Patient' },
  { key: 'record', label: 'Record' },
  { key: 'report', label: 'Report' },
] as const

type StepKey = (typeof STEPS)[number]['key']

/** Everything the patient agrees to with the one-tap Terms & Conditions. */
const ALL_CONSENTS: ConsentType[] = ['PATIENT_DATA_COLLECTION', 'CLINICAL_DOCUMENTATION', 'CONSULTATION_RECORDING', 'AI_PROCESSING']

export type ResumeConsultation = {
  id: string
  status: ConsultationState
  transcript_text: string | null
  report: unknown
  consultation_date: string | null
  /** This visit's "I am suffering from", set when the consultation started. */
  chief_complaint?: string | null
}

type Props = {
  doctor: { userId: string; name: string; registrationNumber: string | null }
  clinicName: string
  patient: WizardPatient | null
  media: ClinicalMediaItem[]
  consentTypes: ConsentType[]
  /** An unsigned consultation being continued (from /consultations/[id]). */
  consultation?: ResumeConsultation | null
}

class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) {
    const message =
      typeof json.error === 'string' ? json.error : typeof json.error?.message === 'string' ? json.error.message : `Request failed (${res.status})`
    throw new ApiError(message, res.status)
  }
  return json as T
}

const encounterLabel = (iso: string | null | undefined) =>
  new Date(iso || Date.now()).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })

/** "Ear pain; Fever" → ["Ear pain", "Fever"] (the check-in form joins its picks with '; '). */
const splitComplaints = (value: string | null | undefined) =>
  (value ?? '').split(';').map((s) => s.trim()).filter(Boolean)

const doctorLabel = (name: string) => `Dr. ${name.replace(/^Dr\.?\s*/i, '')}`

function initialStep(consultation: ResumeConsultation | null | undefined, patient: WizardPatient | null): StepKey {
  if (!consultation) return 'patient'
  if (consultation.report || consultation.transcript_text || ['CLINICAL_ENTRY', 'DOCTOR_REVIEW'].includes(consultation.status)) return 'report'
  return patient ? 'record' : 'patient'
}

type SearchResult = { id: string; full_name: string | null; age: number | null; date_of_birth: string | null; gender: string | null; phone: string | null; patient_number: number | null; chief_complaint: string | null }

/** Type part of a name ("TAN") and pick the patient ("Tanmay"); their check-in details load with them. */
function PatientSearch() {
  const router = useRouter()
  const id = useId()
  const [q, setQ] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [loading, setLoading] = useState(false)
  const [active, setActive] = useState(0)
  const [opening, setOpening] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)

  useEffect(() => {
    const term = q.trim()
    abort.current?.abort()
    if (term.length < 2) {
      setResults([])
      setLoading(false)
      return
    }
    const controller = new AbortController()
    abort.current = controller
    setLoading(true)
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/patients?q=${encodeURIComponent(term)}`, { signal: controller.signal })
        const json = await res.json().catch(() => ({}))
        setResults(Array.isArray(json.patients) ? json.patients : [])
        setActive(0)
      } catch (err) {
        if ((err as Error).name !== 'AbortError') setResults([])
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, 180)
    return () => {
      clearTimeout(t)
      controller.abort()
    }
  }, [q])

  function open(p: SearchResult) {
    setOpening(p.id)
    router.push(`/consultations/new?patient_id=${p.id}`)
  }

  return (
    <div className="relative">
      <label htmlFor={id} className={ui.label}>
        Search patient by name
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden />
        <input
          id={id}
          role="combobox"
          aria-expanded={results.length > 0}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          autoComplete="off"
          autoFocus
          className={cn(ui.input, 'pl-9')}
          placeholder="Start typing, e.g. Tan"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setActive((i) => Math.min(i + 1, results.length - 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActive((i) => Math.max(i - 1, 0))
            } else if (e.key === 'Enter' && results[active]) {
              e.preventDefault()
              open(results[active])
            }
          }}
        />
        {loading && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-subtle" aria-hidden />}
      </div>
      {results.length > 0 && (
        <ul id={`${id}-list`} role="listbox" aria-label="Matching patients" className={ui.dropdown}>
          {results.map((p, i) => (
            <li
              key={p.id}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault()
                open(p)
              }}
              onMouseEnter={() => setActive(i)}
              className={cn('flex cursor-pointer items-center justify-between gap-3 px-3 py-2.5', i === active ? 'bg-brand-50' : '')}
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-ink">{p.full_name || 'Unnamed patient'}</span>
                <span className="block truncate text-[11px] text-muted">
                  {[formatPatientAge(p), p.gender, p.phone, p.chief_complaint].filter(Boolean).join(' · ') || 'No details'}
                </span>
              </span>
              {opening === p.id ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-brand-600" aria-hidden />
              ) : (
                p.patient_number !== null && <span className="shrink-0 font-mono text-[11px] text-subtle">#{p.patient_number}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      {q.trim().length >= 2 && !loading && results.length === 0 && <p className="mt-2 text-xs text-muted">No patient matches “{q.trim()}”. Add them as a walk-in below.</p>}
    </div>
  )
}

export default function ConsultationWizard({ doctor, clinicName, patient, media, consentTypes, consultation }: Props) {
  const router = useRouter()
  const [step, setStep] = useState<StepKey>(() => initialStep(consultation, patient))
  const stepIndex = STEPS.findIndex((s) => s.key === step)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [consultationId, setConsultationId] = useState<string | null>(consultation?.id ?? null)
  const [status] = useState<ConsultationState>(consultation?.status ?? 'CREATED')
  const [encounterAt] = useState(() => consultation?.consultation_date ?? new Date().toISOString())
  const [granted, setGranted] = useState<ConsentType[]>(consentTypes)
  const [termsOpen, setTermsOpen] = useState(false)
  // Photos and videos added while recording stay visible in the report step.
  const [mediaItems, setMediaItems] = useState(media)
  // Replaces the old anatomical-region selector: prefilled from check-in, editable by the doctor.
  const [complaints, setComplaints] = useState<string[]>(() => splitComplaints(consultation?.chief_complaint ?? patient?.chief_complaint))
  const [walkIn, setWalkIn] = useState({ full_name: '', date_of_birth: '', gender: '' as '' | 'male' | 'female' | 'other', phone: '', email: '' })
  const hasRecordingConsent = granted.includes('CONSULTATION_RECORDING')
  const hasAiConsent = granted.includes('AI_PROCESSING')

  const recorder = useAudioRecorder({
    patientId: patient?.id ?? null,
    consultationId,
    onError: (message) => setError(message),
    // After recording, go straight to the report.
    onTranscribed: () => setStep('report'),
  })
  const transcript = recorder.transcript || consultation?.transcript_text || null

  async function startConsultation(patientId: string, complaint: string | null) {
    const created = await api<{ consultation: { id: string } }>('/api/consultations', {
      method: 'POST',
      body: JSON.stringify({ patientId, chiefComplaint: complaint ?? undefined }),
    })
    setConsultationId(created.consultation.id)
    // The URL now names this visit, so a reload continues it instead of starting a new one.
    window.history.replaceState(null, '', `/consultations/${created.consultation.id}`)
    return created.consultation.id
  }

  async function continueWithPatient() {
    if (!patient || busy) return
    setBusy(true)
    setError(null)
    try {
      if (!consultationId) await startConsultation(patient.id, complaints.join('; ') || null)
      setStep('record')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start the consultation')
    } finally {
      setBusy(false)
    }
  }

  async function addWalkIn() {
    if (busy) return
    setError(null)
    if (!walkIn.full_name.trim()) return setError('Patient name is required')
    const dob = validateDateOfBirth(walkIn.date_of_birth)
    if (dob.ok === false) return setError(dob.error)
    setBusy(true)
    try {
      const created = await api<{ patient: { id: string } }>('/api/patients', {
        method: 'POST',
        body: JSON.stringify({
          fullName: walkIn.full_name.trim(),
          dateOfBirth: walkIn.date_of_birth,
          gender: walkIn.gender || undefined,
          phone: walkIn.phone.trim() || undefined,
          email: walkIn.email.trim() || undefined,
        }),
      })
      router.push(`/consultations/new?patient_id=${created.patient.id}`)
    } catch (err) {
      setBusy(false)
      setError(
        err instanceof ApiError && err.status === 409
          ? 'This patient is already registered — search for them by name above.'
          : err instanceof Error
            ? err.message
            : 'Could not add the patient',
      )
    }
  }

  /** One tap: the patient agreed to the Terms & Conditions (all purposes), then recording starts. */
  async function agreeAndRecord() {
    if (!patient || !consultationId || busy) return
    setBusy(true)
    setError(null)
    try {
      await api('/api/consents', { method: 'POST', body: JSON.stringify({ patientId: patient.id, consultationId, types: ALL_CONSENTS }) })
      setGranted(ALL_CONSENTS)
      await recorder.start()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record the agreement')
    } finally {
      setBusy(false)
    }
  }

  const ageGender = patient ? [patient.age_label, patient.gender ? patient.gender.charAt(0).toUpperCase() + patient.gender.slice(1) : null].filter(Boolean).join(' · ') : ''

  return (
    <div className="min-h-full bg-canvas">
      <header className="sticky top-0 z-20 border-b border-line bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-brand-glow">
              <Stethoscope className="h-5 w-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="eyebrow">Consultation · Step {stepIndex + 1} of {STEPS.length}</p>
              <h1 className="truncate font-display text-lg font-bold tracking-tight text-ink">
                {patient?.full_name ?? 'New consultation'}
                {ageGender && <span className="ml-2 text-sm font-medium text-muted">{ageGender}</span>}
              </h1>
            </div>
          </div>
          <nav aria-label="Consultation progress">
            <ol className="flex items-center gap-1.5">
              {STEPS.map((s, i) => {
                const done = i < stepIndex
                const current = i === stepIndex
                return (
                  <li key={s.key} className="flex items-center gap-1.5" aria-current={current ? 'step' : undefined}>
                    <span
                      className={cn(
                        'flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-xs font-semibold',
                        current && 'bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-200',
                        done && 'text-emerald-700',
                        !done && !current && 'text-subtle',
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-6 w-6 items-center justify-center rounded-full text-[11px] tabular-nums',
                          done && 'bg-emerald-500 text-white',
                          current && 'bg-brand-600 text-white shadow-brand-glow',
                          !done && !current && 'bg-white ring-1 ring-inset ring-line-strong',
                        )}
                        aria-hidden
                      >
                        {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
                      </span>
                      {s.label}
                    </span>
                    {i < STEPS.length - 1 && <span className={cn('h-px w-5', done ? 'bg-emerald-300' : 'bg-line-strong')} aria-hidden />}
                  </li>
                )
              })}
            </ol>
          </nav>
        </div>
        <div className="h-0.5 bg-line" aria-hidden>
          <div className="h-full bg-brand-gradient transition-all duration-500" style={{ width: `${(stepIndex / (STEPS.length - 1)) * 100}%` }} />
        </div>
      </header>

      <div className="mx-auto max-w-6xl animate-fade-in-up space-y-5 px-4 py-6 lg:px-8 lg:py-8">
        {error && (
          <div className={cn(ui.alertError, 'flex items-start justify-between gap-4')} role="alert">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden />
              <p>{error}</p>
            </div>
            <button type="button" onClick={() => setError(null)} className="shrink-0 text-xs font-semibold text-rose-700 hover:text-rose-900">
              Dismiss
            </button>
          </div>
        )}

        {step === 'patient' && !patient && (
          <div className="mx-auto max-w-3xl space-y-5">
            <section className={ui.panel} aria-labelledby="find-title">
              <h2 id="find-title" className={cn(ui.panelTitle, 'mb-4')}>
                Find the patient
              </h2>
              <PatientSearch />
            </section>
            <section className={ui.panel} aria-labelledby="walkin-title">
              <div className="mb-4 flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-brand-600" aria-hidden />
                <h2 id="walkin-title" className={ui.panelTitle}>
                  New walk-in patient
                </h2>
              </div>
              <div className="space-y-4">
                <div>
                  <label htmlFor="wiz-name" className={ui.label}>
                    Patient name *
                  </label>
                  <input
                    id="wiz-name"
                    className={ui.input}
                    autoComplete="off"
                    placeholder="Full name"
                    value={walkIn.full_name}
                    onChange={(e) => setWalkIn({ ...walkIn, full_name: e.target.value })}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <DobField id="wiz-dob" variant="clinical" value={walkIn.date_of_birth} onChange={(value) => setWalkIn({ ...walkIn, date_of_birth: value })} />
                  <div>
                    <label htmlFor="wiz-gender" className={ui.label}>
                      Gender
                    </label>
                    <select
                      id="wiz-gender"
                      className={ui.input}
                      value={walkIn.gender}
                      onChange={(e) => setWalkIn({ ...walkIn, gender: e.target.value as typeof walkIn.gender })}
                    >
                      <option value="">Select</option>
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="wiz-phone" className={ui.label}>
                      Phone
                    </label>
                    <input id="wiz-phone" className={ui.input} inputMode="tel" placeholder="+91" value={walkIn.phone} onChange={(e) => setWalkIn({ ...walkIn, phone: e.target.value })} />
                  </div>
                  <div>
                    <label htmlFor="wiz-email" className={ui.label}>
                      Email
                    </label>
                    <input
                      id="wiz-email"
                      className={ui.input}
                      type="email"
                      placeholder="name@example.com"
                      value={walkIn.email}
                      onChange={(e) => setWalkIn({ ...walkIn, email: e.target.value })}
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button type="button" className={ui.btnPrimary} onClick={addWalkIn} disabled={busy}>
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <UserPlus className="h-4 w-4" aria-hidden />}
                    Add patient &amp; continue
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}

        {step === 'patient' && patient && (
          <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
            <section className={ui.panel} aria-labelledby="patient-title">
              <div className={ui.panelHeader}>
                <h2 id="patient-title" className={ui.panelTitle}>
                  Patient details
                </h2>
                {!consultation && (
                  <Link href="/consultations/new" className={ui.btnGhost}>
                    Change patient
                  </Link>
                )}
              </div>
              <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
                {[
                  ['Name', patient.full_name],
                  ['Date of birth / age', [patient.dob_label, patient.age_label].filter(Boolean).join(' · ') || 'Not recorded'],
                  ['Gender', patient.gender ? patient.gender.charAt(0).toUpperCase() + patient.gender.slice(1) : 'Not recorded'],
                  ['Phone', patient.phone || 'Not recorded'],
                  ['Patient ID', patient.patient_number !== null ? `#${patient.patient_number}` : '—'],
                  ['Token', patient.queue_token ?? '—'],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className={ui.label}>{k}</dt>
                    <dd className="font-medium text-ink">{v}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-6 grid gap-4 border-t border-line pt-5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="wiz-suffering" className={cn(ui.label, 'flex items-center gap-1.5')}>
                    <FileText className="h-3.5 w-3.5 text-brand-600" aria-hidden />I am suffering from
                  </label>
                  <ConditionsCombobox
                    endpoint="/api/reference/conditions"
                    inputId="wiz-suffering"
                    describedBy="wiz-suffering-hint"
                    value={complaints}
                    onChange={setComplaints}
                  />
                  <p id="wiz-suffering-hint" className="mt-1.5 text-xs text-muted">
                    {patient.chief_complaint ? 'From the patient’s check-in. Add or remove as you confirm with the patient.' : 'Not filled at check-in — type to search, e.g. “co” for cough.'}
                  </p>
                </div>
                <div>
                  <p className={cn(ui.label, 'flex items-center gap-1.5')}>
                    <Pill className="h-3.5 w-3.5 text-brand-600" aria-hidden />
                    Current medicines
                  </p>
                  <p className="text-sm text-ink">{patient.reported_medications || 'None reported'}</p>
                </div>
                <div>
                  <p className={cn(ui.label, 'flex items-center gap-1.5')}>
                    <AlertTriangle className="h-3.5 w-3.5 text-rose-600" aria-hidden />
                    Allergies
                  </p>
                  <p className={cn('text-sm', patient.known_allergies ? 'font-semibold text-rose-700' : 'text-ink')}>{patient.known_allergies || 'None reported'}</p>
                </div>
              </div>
            </section>
            <aside>
              <section className={ui.panel}>
                <h2 className={cn(ui.panelTitle, 'mb-3')}>Photos &amp; documents</h2>
                {media.length ? <ClinicalMediaPanel patientId={patient.id} initialMedia={media} readOnly /> : <p className="text-xs text-muted">None uploaded at check-in.</p>}
              </section>
            </aside>
          </div>
        )}

        {step === 'record' && patient && consultationId && (
          <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
            <section className={ui.panel} aria-labelledby="rec-title">
              <div className={ui.panelHeader}>
                <div>
                  <h2 id="rec-title" className={ui.panelTitle}>
                    Record the consultation
                  </h2>
                  <p className="mt-1 text-xs text-muted">
                    Up to {Math.round(recorder.maxRecordingSeconds / 60)} minutes. Doctor and patient are labelled separately; the audio is deleted once the
                    transcript is ready. The report opens as soon as it is transcribed.
                  </p>
                </div>
              </div>
              <div
                className={cn(
                  'flex flex-col items-center gap-4 rounded-2xl border px-6 py-8 text-center transition',
                  recorder.isRecording ? 'border-rose-200 bg-rose-50/50' : 'border-dashed border-line-strong bg-surface-raised',
                )}
                aria-live="polite"
              >
                <span
                  className={cn(
                    'flex h-16 w-16 items-center justify-center rounded-full ring-8 transition',
                    recorder.isRecording ? 'bg-rose-600 text-white ring-rose-100' : 'bg-white text-brand-600 shadow-card ring-brand-50',
                    recorder.isRecording && !recorder.isPaused && 'animate-pulse',
                  )}
                >
                  {recorder.isTranscribing ? <Loader2 className="h-7 w-7 animate-spin" aria-hidden /> : <Mic className="h-7 w-7" aria-hidden />}
                </span>
                {recorder.isRecording ? (
                  <div>
                    <p className="font-display text-3xl font-bold tabular-nums tracking-tight text-ink">{recorder.formatElapsed(recorder.elapsed)}</p>
                    <p className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-rose-600">
                      <span className={cn('h-2 w-2 rounded-full bg-rose-500', !recorder.isPaused && 'animate-pulse')} />
                      {recorder.isPaused ? 'Paused' : 'Recording'}
                    </p>
                  </div>
                ) : recorder.isTranscribing ? (
                  <p className="text-sm font-medium text-brand-700">{recorder.progressNote ?? 'Transcribing…'}</p>
                ) : (
                  <p className="text-sm text-muted">{transcript ? 'Transcript ready.' : 'Start when the patient is ready.'}</p>
                )}
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {!recorder.isRecording ? (
                    hasRecordingConsent ? (
                      <button type="button" className={ui.btnDanger} onClick={() => recorder.start()} disabled={recorder.isTranscribing || busy}>
                        <span className="h-2.5 w-2.5 rounded-full bg-white" aria-hidden />
                        {transcript ? 'Record again' : 'Start recording'}
                      </button>
                    ) : (
                      <div className="flex flex-col items-center gap-2">
                        <button type="button" className={ui.btnDanger} onClick={agreeAndRecord} disabled={recorder.isTranscribing || busy}>
                          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ShieldCheck className="h-4 w-4" aria-hidden />}
                          Patient agreed to Terms · Start recording
                        </button>
                        <p className="text-[11px] text-muted">
                          By tapping, you confirm the patient agreed to the{' '}
                          <button type="button" className="font-semibold text-brand-700 underline underline-offset-2" onClick={() => setTermsOpen(true)}>
                            Terms &amp; Conditions
                          </button>
                          .
                        </p>
                      </div>
                    )
                  ) : (
                    <>
                      {recorder.isPaused ? (
                        <button type="button" className={ui.btnSecondary} onClick={recorder.resume}>
                          <Play className="h-4 w-4" aria-hidden />
                          Resume
                        </button>
                      ) : (
                        <button type="button" className={ui.btnSecondary} onClick={recorder.pause}>
                          <Pause className="h-4 w-4" aria-hidden />
                          Pause
                        </button>
                      )}
                      <button type="button" className={ui.btnPrimary} onClick={() => recorder.stop()}>
                        <Square className="h-3.5 w-3.5 fill-current" aria-hidden />
                        Stop &amp; create report
                      </button>
                    </>
                  )}
                  {recorder.canRetry && !recorder.isTranscribing && (
                    <button type="button" className={ui.btnSecondary} onClick={() => recorder.retry()}>
                      <RotateCcw className="h-4 w-4" aria-hidden />
                      Retry transcription
                    </button>
                  )}
                </div>
              </div>
              {recorder.fallbackNote && <p className={cn(ui.alertWarn, 'mt-4')}>{recorder.fallbackNote}</p>}
              {transcript && !recorder.isRecording && (
                <div className="mt-4">
                  <p className={ui.label}>Transcript</p>
                  <div className={cn(ui.inset, 'max-h-72 overflow-y-auto p-4 text-xs')}>
                    <TranscriptView transcript={transcript} />
                  </div>
                </div>
              )}
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                <p className="text-xs text-muted">Not recording this visit? Write the report directly.</p>
                <button type="button" className={ui.btnSecondary} onClick={() => setStep('report')} disabled={recorder.isRecording || recorder.isTranscribing}>
                  {transcript ? 'Open report' : 'Continue without recording'}
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </section>
            <aside>
              <section className={ui.panel}>
                <h2 className={cn(ui.panelTitle, 'mb-3')}>Photos &amp; videos</h2>
                <ClinicalMediaPanel patientId={patient.id} consultationId={consultationId} initialMedia={mediaItems} onItemsChange={setMediaItems} />
              </section>
            </aside>
          </div>
        )}

        {step === 'report' && patient && consultationId && (
          <ConsultationReport
            consultationId={consultationId}
            patientId={patient.id}
            initialStatus={status}
            initialReport={
              consultation?.report
                ? parseReport(consultation.report)
                : reportFromIntake({ complaint: complaints.join('; '), medications: patient.reported_medications })
            }
            transcript={transcript}
            aiConsent={hasAiConsent}
            admin={{
              patientName: patient.full_name,
              ageLabel: patient.age_label,
              gender: patient.gender,
              patientId: patient.patient_number !== null ? `#${patient.patient_number}` : null,
              phone: patient.phone,
              allergies: patient.known_allergies,
              encounterLabel: encounterLabel(encounterAt),
              department: `${clinicName} · OPD`,
              consultant: doctorLabel(doctor.name),
            }}
            doctor={{ userId: doctor.userId, registrationNumber: doctor.registrationNumber }}
            media={mediaItems}
          />
        )}

        {step === 'patient' && patient && (
          <div className="sticky bottom-0 -mx-4 flex items-center justify-end border-t border-line bg-white/85 px-4 py-3 backdrop-blur-xl lg:-mx-8 lg:px-8">
            <button type="button" className={ui.btnPrimary} onClick={continueWithPatient} disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {consultationId ? 'Continue' : 'Start consultation'}
              {!busy && <ArrowRight className="h-4 w-4" aria-hidden />}
            </button>
          </div>
        )}
      </div>
      <TermsDialog open={termsOpen} onClose={() => setTermsOpen(false)} clinicName={clinicName} />
    </div>
  )
}
