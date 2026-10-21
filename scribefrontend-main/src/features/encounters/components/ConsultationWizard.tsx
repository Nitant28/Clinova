'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
  Mail,
  MessageSquareQuote,
  Mic,
  Pause,
  PenLine,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  Stethoscope,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { ui } from '@/components/ui/clinical-theme'
import { HISTORY_SCHEMAS, ANATOMICAL_REGIONS, type AnatomicalRegion } from '@/features/questionnaire/schemas'
import HistoryReview from '@/features/questionnaire/components/HistoryReview'
import { useAudioRecorder } from '@/features/voice/hooks/useAudioRecorder'
import TranscriptView from '@/components/clinical/TranscriptView'
import DiagnosisPicker, { type DiagnosisValue } from '@/features/investigations/components/DiagnosisPicker'
import { formatIcdCode } from '@/features/investigations/components/DiagnosisSearch'
import PrescriptionEditor from '@/features/medications/components/PrescriptionEditor'
import {
  formatPrescriptionsForNote,
  incompletePrescriptions,
  serializePrescriptions,
  type PrescriptionItem,
} from '@/features/medications/prescription'
import { generateNoteText } from '@/features/summaries/services/consultation-note'
import { VisitSummaryCard } from '@/features/summaries/components/VisitSummaryCard'
import ClinicalMediaPanel from '@/features/documents/components/ClinicalMediaPanel'
import PrivacyNotice from '@/features/consent/components/PrivacyNotice'
import FollowUpPanel from '@/features/followup/components/FollowUpPanel'
import { formatFollowUpsForNote } from '@/features/followup/follow-up'
import DobField from '@/components/forms/DobField'
import { formatDob, formatPatientAge, validateDateOfBirth } from '@/lib/clinical/age'
import { analysisTextFromStoredTranscript } from '@/lib/transcript/document'
import type { ConsultationState, FollowUpItem } from '@/types/database'

const STEPS = [
  { key: 'patient', label: 'Patient' },
  { key: 'consent', label: 'Consent' },
  { key: 'recording', label: 'Recording' },
  { key: 'history', label: 'History' },
  { key: 'followup', label: 'Follow-up' },
  { key: 'clinical', label: 'Diagnosis & Rx' },
  { key: 'note', label: 'Review & sign' },
] as const

type StepKey = (typeof STEPS)[number]['key']

const REGION_HINTS: Partial<Record<AnatomicalRegion, string>> = {
  ear: 'Otology',
  nose: 'Rhinology & sinus',
  throat: 'Laryngology & pharynx',
}

type PrefillPatient = {
  id?: string
  full_name?: string | null
  age?: number | null
  date_of_birth?: string | null
  gender?: string | null
  phone?: string | null
  email?: string | null
  chief_complaint?: string | null
  known_allergies?: string | null
} | null

type PrefillMedia = {
  id: string
  file_name: string | null
  mime_type: string | null
  storage_path?: string
  source?: string | null
  created_at?: string | null
}

type Props = {
  doctorId: string
  doctorName: string
  clinicId: string
  prefillPatient?: PrefillPatient
  intakeMedia?: PrefillMedia[]
}

type Detected = { symptom_id: string; evidence: string; details: Record<string, string | null> }

type ExtractState =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'done'; count: number; source: 'transcript' | 'intake'; dropped: number }
  | { kind: 'error'; message: string; code?: string }

class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string, readonly body?: Record<string, unknown>) {
    super(message)
  }
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) {
    const message =
      typeof json.error === 'string'
        ? json.error
        : json.error && typeof json.error === 'object' && typeof json.error.message === 'string'
          ? json.error.message
          : `Request failed (${res.status})`
    throw new ApiError(message, res.status, typeof json.code === 'string' ? json.code : undefined, json)
  }
  return json as T
}

export default function ConsultationWizard({ doctorName, prefillPatient, intakeMedia = [] }: Props) {
  const router = useRouter()
  const inFlight = useRef(false)
  const [stepIndex, setStepIndex] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [patientId, setPatientId] = useState<string | null>(prefillPatient?.id ?? null)
  const [consultationId, setConsultationId] = useState<string | null>(null)
  const consultationIdRef = useRef<string | null>(null)
  const [status, setStatus] = useState<ConsultationState>('CREATED')

  const [patientForm, setPatientForm] = useState({
    full_name: prefillPatient?.full_name ?? '',
    date_of_birth: prefillPatient?.date_of_birth ?? '',
    gender: (prefillPatient?.gender ?? '') as '' | 'male' | 'female' | 'other',
    phone: prefillPatient?.phone ?? '',
    email: prefillPatient?.email ?? '',
  })
  const isExistingPatient = Boolean(prefillPatient?.id)
  const intakeComplaint = prefillPatient?.chief_complaint?.trim() || null
  const [region, setRegion] = useState<AnatomicalRegion | null>(null)

  const [consents, setConsents] = useState({ data: false, recording: false, ai: false })
  const [grantedConsents, setGrantedConsents] = useState({ recording: false, ai: false })

  const [detected, setDetected] = useState<Detected[]>([])
  const [verified, setVerified] = useState<Detected[]>([])
  const [historyVersion, setHistoryVersion] = useState(0)
  const [extract, setExtract] = useState<ExtractState>({ kind: 'idle' })
  const autoExtractedFor = useRef<string | null>(null)

  const [followUps, setFollowUps] = useState<FollowUpItem[]>([])
  const [diagnosis, setDiagnosis] = useState<DiagnosisValue>({ code: '', name: '', source: null, status: null })
  const [examination, setExamination] = useState('')
  const [prescriptions, setPrescriptions] = useState<PrescriptionItem[]>([])
  const [note, setNote] = useState('')
  const [reviewed, setReviewed] = useState(false)
  const [summary, setSummary] = useState<
    | { kind: 'idle' }
    | { kind: 'loading' }
    | { kind: 'done'; visitReport: string; professionalBrief: string; provider: string }
    | { kind: 'error'; message: string }
  >({ kind: 'idle' })

  const schema = region ? HISTORY_SCHEMAS[region] : null
  const step = STEPS[stepIndex]
  const recorder = useAudioRecorder({
    patientId,
    consultationId,
    onError: (message) => setError(message),
  })
  const transcript = recorder.transcript
  const patientAgeLabel = formatPatientAge({ date_of_birth: patientForm.date_of_birth, age: prefillPatient?.age ?? null })
  const verifiedForApi = useMemo(() => verified.map(({ symptom_id, details }) => ({ symptom_id, details })), [verified])

  async function patchConsultation(body: Record<string, unknown>, idOverride?: string) {
    const id = idOverride ?? consultationIdRef.current
    if (!id) throw new Error('Consultation has not been created yet')
    const json = await api<{ consultation: { status: ConsultationState } }>(`/api/consultations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    })
    if (json.consultation?.status) setStatus(json.consultation.status)
    return json
  }

  async function ensureRecords() {
    let pid = patientId
    if (!pid) {
      try {
        const created = await api<{ patient: { id: string } }>('/api/patients', {
          method: 'POST',
          body: JSON.stringify({
            fullName: patientForm.full_name.trim(),
            dateOfBirth: patientForm.date_of_birth,
            gender: patientForm.gender || undefined,
            phone: patientForm.phone.trim() || undefined,
            email: patientForm.email.trim() || undefined,
          }),
        })
        pid = created.patient.id
        setPatientId(pid)
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          throw new Error('A patient with these details already exists. Open them from Patients and start the consultation from their record.')
        }
        throw err
      }
    }

    let cid = consultationIdRef.current
    if (!cid) {
      const created = await api<{ consultation: { id: string; status: ConsultationState } }>('/api/consultations', {
        method: 'POST',
        body: JSON.stringify({ patientId: pid, chiefComplaint: intakeComplaint ?? undefined }),
      })
      cid = created.consultation.id
      consultationIdRef.current = cid
      setConsultationId(cid)
      setStatus(created.consultation.status)
      await patchConsultation({ status: 'CONSENT_PENDING', region }, cid)
    } else {
      await patchConsultation({ region }, cid)
    }
    return { patientId: pid, consultationId: cid }
  }

  const runExtraction = useCallback(
    async (source: 'transcript' | 'intake') => {
      if (!region || !patientId) return
      setExtract({ kind: 'running' })
      setError(null)
      try {
        const json = await api<{ detected: Detected[]; dropped_ungrounded?: number }>('/api/ai/extract-history', {
          method: 'POST',
          body: JSON.stringify({ region, patientId, consultationId: consultationIdRef.current, source }),
        })
        const next = Array.isArray(json.detected) ? json.detected : []
        // Keep anything the doctor already ticked; add what the AI found.
        setDetected((prev) => {
          const map = new Map(prev.map((d) => [d.symptom_id, d]))
          next.forEach((d) => map.set(d.symptom_id, d))
          const merged = Array.from(map.values())
          setVerified(merged)
          return merged
        })
        setHistoryVersion((v) => v + 1)
        setExtract({ kind: 'done', count: next.length, source, dropped: json.dropped_ungrounded ?? 0 })
      } catch (err) {
        setExtract({
          kind: 'error',
          message: err instanceof Error ? err.message : 'History extraction failed',
          code: err instanceof ApiError ? err.code : undefined,
        })
      }
    },
    [patientId, region],
  )

  // Extract once per transcript when the doctor reaches the History step (AI consent permitting).
  useEffect(() => {
    if (step.key !== 'history' || !transcript || !grantedConsents.ai || !region) return
    const key = `${region}:${transcript.length}:${transcript.slice(0, 64)}`
    if (autoExtractedFor.current === key) return
    autoExtractedFor.current = key
    void runExtraction('transcript')
  }, [step.key, transcript, grantedConsents.ai, region, runExtraction])

  function changeRegion(next: AnatomicalRegion) {
    if (next === region) return
    if (verified.length && !window.confirm('Changing the region clears the history selected for the current region. Continue?')) return
    setRegion(next)
    setDetected([])
    setVerified([])
    setHistoryVersion((v) => v + 1)
    setDiagnosis({ code: '', name: '', source: null, status: null })
    autoExtractedFor.current = null
    if (consultationIdRef.current) void patchConsultation({ region: next }).catch(() => {})
  }

  function composeNote() {
    return generateNoteText({
      doctorName,
      patientName: patientForm.full_name,
      patientAge: patientAgeLabel,
      region: region ?? undefined,
      intakeComplaint,
      verified,
      followUps: formatFollowUpsForNote(followUps),
      examination,
      diagnosis: diagnosis.code ? `${diagnosis.name} (ICD-10 ${formatIcdCode(diagnosis.code)})` : undefined,
      diagnosisStatus: diagnosis.status,
      medications: formatPrescriptionsForNote(prescriptions),
    })
  }

  async function requestSummary(composed: string) {
    setSummary({ kind: 'loading' })
    try {
      const json = await api<{ visitReport: string; professionalBrief: string; provider: string }>('/api/summaries/professional', {
        method: 'POST',
        body: JSON.stringify({
          patientId,
          consultationId: consultationIdRef.current,
          transcript: transcript ? analysisTextFromStoredTranscript(transcript) : undefined,
          note: composed,
          diagnosis: diagnosis.code ? `${diagnosis.name} (${diagnosis.code})` : undefined,
          examination,
          medications: formatPrescriptionsForNote(prescriptions),
          region,
          patientName: patientForm.full_name,
          verified,
        }),
      })
      setSummary({ kind: 'done', visitReport: json.visitReport, professionalBrief: json.professionalBrief, provider: json.provider })
    } catch (err) {
      setSummary({ kind: 'error', message: err instanceof Error ? err.message : 'Summary unavailable' })
    }
  }

  async function goNext() {
    if (inFlight.current) return
    inFlight.current = true
    setError(null)
    setSaving(true)
    try {
      const key: StepKey = step.key
      if (key === 'patient') {
        if (!patientForm.full_name.trim()) throw new Error('Patient name is required')
        if (!isExistingPatient) {
          const dob = validateDateOfBirth(patientForm.date_of_birth)
          if (dob.ok === false) throw new Error(dob.error)
        }
        if (!region) throw new Error('Select the anatomical region (ear, nose, or throat)')
        await ensureRecords()
      }
      if (key === 'consent') {
        if (!consents.data) throw new Error('Data collection consent is required to document this consultation')
        if (!patientId) throw new Error('Patient record is missing')
        const types = ['PATIENT_DATA_COLLECTION', 'CLINICAL_DOCUMENTATION']
        if (consents.recording) types.push('CONSULTATION_RECORDING')
        if (consents.ai) types.push('AI_PROCESSING')
        await api('/api/consents', {
          method: 'POST',
          body: JSON.stringify({ patientId, consultationId: consultationIdRef.current, types }),
        })
        setGrantedConsents({ recording: consents.recording, ai: consents.ai })
        await patchConsultation({ status: 'CONSENT_GRANTED' })
      }
      if (key === 'recording') {
        if (recorder.isRecording) throw new Error('Stop the recording before continuing')
        if (recorder.isTranscribing) throw new Error('Wait for transcription to finish')
      }
      if (key === 'history' && region) {
        await patchConsultation({ history_text: generateNoteText({ region, verified, intakeComplaint }) })
      }
      if (key === 'clinical') {
        if (!diagnosis.code || !diagnosis.name) throw new Error('Select a diagnosis before continuing')
        if (!diagnosis.status) throw new Error('Mark the diagnosis as working or confirmed')
        const incomplete = incompletePrescriptions(prescriptions)
        if (incomplete.length) throw new Error(`Enter dose and frequency for: ${incomplete.map((i) => i.name).join(', ')}`)
        const composed = composeNote()
        setNote(composed)
        setReviewed(false)
        await patchConsultation({
          diagnosis_code: diagnosis.code,
          diagnosis_name: diagnosis.name,
          diagnosis_source: diagnosis.source,
          diagnosis_status: diagnosis.status,
          current_medications: serializePrescriptions(prescriptions),
          examination_text: examination || null,
          note_text: composed,
          status: 'CLINICAL_ENTRY',
        })
        if (grantedConsents.ai) void requestSummary(composed)
        else setSummary({ kind: 'error', message: 'AI processing consent was not given — no AI summary generated.' })
      }
      setStepIndex((i) => Math.min(i + 1, STEPS.length - 1))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not continue')
    } finally {
      setSaving(false)
      inFlight.current = false
    }
  }

  async function finish() {
    const id = consultationIdRef.current
    if (!id || inFlight.current) return
    if (!reviewed) {
      setError('Confirm that you have reviewed the note before signing.')
      return
    }
    if (!note.trim()) {
      setError('The note cannot be empty.')
      return
    }
    inFlight.current = true
    setSaving(true)
    setError(null)
    try {
      const done = summary.kind === 'done' ? summary : null
      await patchConsultation({
        note_text: note,
        clinical_notes: note,
        final_conclusion: diagnosis.name || null,
        ai_summary: done?.visitReport ?? null,
        professional_brief: done?.professionalBrief ?? null,
        summary_provider: done?.provider ?? null,
        status: 'COMPLETED',
      })
      router.push(`/consultations/${id}`)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete consultation')
      inFlight.current = false
      setSaving(false)
    }
  }

  const symptomIds = verified.map((v) => v.symptom_id)
  const showMedia = Boolean(consultationId && patientId) && ['recording', 'history', 'followup', 'clinical'].includes(step.key)

  return (
    <div className="min-h-full bg-canvas">
      <header className="sticky top-0 z-20 border-b border-line bg-white/85 backdrop-blur-xl">
        <div className="mx-auto max-w-6xl space-y-4 px-4 py-4 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-brand-glow">
              <Stethoscope className="h-5 w-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="eyebrow">
                New consultation · Step {stepIndex + 1} of {STEPS.length}
              </p>
              <h1 className="truncate font-display text-lg font-bold tracking-tight text-ink">
                {patientForm.full_name || 'New patient'}
                {patientAgeLabel && <span className="ml-2 text-sm font-medium text-muted">{patientAgeLabel}</span>}
              </h1>
            </div>
          </div>
          <nav aria-label="Consultation progress" className="-mx-1 overflow-x-auto px-1 pb-0.5">
            <ol className="flex min-w-max items-center lg:min-w-0">
              {STEPS.map((s, i) => {
                const done = i < stepIndex
                const current = i === stepIndex
                return (
                  <li key={s.key} className={cn('flex items-center', i < STEPS.length - 1 && 'lg:flex-1')} aria-current={current ? 'step' : undefined}>
                    <span
                      className={cn(
                        'flex items-center gap-2 whitespace-nowrap rounded-full py-1 pl-1 pr-1 text-xs font-semibold transition',
                        current && 'bg-brand-50 pr-3 text-brand-700 ring-1 ring-inset ring-brand-200',
                        done && 'text-emerald-700 lg:pr-2',
                        !done && !current && 'text-subtle lg:pr-2',
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-6 w-6 items-center justify-center rounded-full text-[11px] tabular-nums',
                          done && 'bg-emerald-500 text-white',
                          current && 'bg-brand-600 text-white shadow-brand-glow',
                          !done && !current && 'bg-white text-subtle ring-1 ring-inset ring-line-strong',
                        )}
                        aria-hidden
                      >
                        {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
                      </span>
                      <span className={cn(current ? 'inline' : 'hidden lg:inline')}>{s.label}</span>
                    </span>
                    {i < STEPS.length - 1 && (
                      <span className={cn('mx-1.5 h-px w-4 lg:flex-1', done ? 'bg-emerald-300' : 'bg-line-strong')} aria-hidden />
                    )}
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
              <div>
                <p className="font-semibold">Unable to continue</p>
                <p className="mt-0.5 text-xs">{error}</p>
              </div>
            </div>
            <button type="button" onClick={() => setError(null)} className="shrink-0 text-xs font-semibold text-rose-700 hover:text-rose-900">
              Dismiss
            </button>
          </div>
        )}

        {step.key === 'patient' && (
          <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
            <section className={ui.panel} aria-labelledby="patient-title">
              <div className={ui.panelHeader}>
                <div>
                  <h2 id="patient-title" className={ui.panelTitle}>
                    Patient details
                  </h2>
                  <p className="mt-1 text-xs text-muted">Confirm who you are seeing and the region you are examining.</p>
                </div>
                {isExistingPatient && <span className={cn(ui.chip, ui.chipNeutral)}>Registered patient</span>}
              </div>
              {isExistingPatient ? (
                <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className={ui.label}>Name</dt>
                    <dd className="font-medium text-ink">{patientForm.full_name}</dd>
                  </div>
                  <div>
                    <dt className={ui.label}>Date of birth / age</dt>
                    <dd className="font-medium text-ink">
                      {formatDob(prefillPatient?.date_of_birth) ?? 'Not recorded'}
                      {patientAgeLabel ? ` · ${patientAgeLabel}` : ''}
                    </dd>
                  </div>
                  <div>
                    <dt className={ui.label}>Gender</dt>
                    <dd className="font-medium capitalize text-ink">{prefillPatient?.gender || 'Not recorded'}</dd>
                  </div>
                  <div>
                    <dt className={ui.label}>Phone</dt>
                    <dd className="font-mono text-ink">{prefillPatient?.phone || 'Not recorded'}</dd>
                  </div>
                  {prefillPatient?.known_allergies && (
                    <div className="sm:col-span-2">
                      <dt className={ui.label}>Reported allergies</dt>
                      <dd className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 font-semibold text-rose-800">
                        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
                        {prefillPatient.known_allergies}
                      </dd>
                    </div>
                  )}
                </dl>
              ) : (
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
                      value={patientForm.full_name}
                      onChange={(e) => setPatientForm({ ...patientForm, full_name: e.target.value })}
                    />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <DobField
                      id="wiz-dob"
                      variant="clinical"
                      value={patientForm.date_of_birth}
                      onChange={(value) => setPatientForm({ ...patientForm, date_of_birth: value })}
                    />
                    <div>
                      <label htmlFor="wiz-gender" className={ui.label}>
                        Gender
                      </label>
                      <select
                        id="wiz-gender"
                        className={ui.input}
                        value={patientForm.gender}
                        onChange={(e) => setPatientForm({ ...patientForm, gender: e.target.value as typeof patientForm.gender })}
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
                      <input
                        id="wiz-phone"
                        className={ui.input}
                        inputMode="tel"
                        placeholder="+91"
                        value={patientForm.phone}
                        onChange={(e) => setPatientForm({ ...patientForm, phone: e.target.value })}
                      />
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
                        value={patientForm.email}
                        onChange={(e) => setPatientForm({ ...patientForm, email: e.target.value })}
                      />
                    </div>
                  </div>
                </div>
              )}

              <fieldset className="mt-6 border-t border-line pt-5">
                <legend className="sr-only">Anatomical region</legend>
                <p className={ui.label} aria-hidden>
                  Anatomical region *
                </p>
                <div className="grid grid-cols-3 gap-3" role="radiogroup" aria-label="Anatomical region">
                  {ANATOMICAL_REGIONS.map((r) => {
                    const active = region === r
                    return (
                      <button
                        key={r}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => changeRegion(r)}
                        className={cn(
                          'group relative flex flex-col items-start gap-1 rounded-xl border px-4 py-3.5 text-left transition',
                          active
                            ? 'border-brand-400 bg-brand-50 ring-4 ring-brand-500/10'
                            : 'border-line-strong bg-white hover:border-brand-200 hover:bg-surface-raised',
                        )}
                      >
                        <span className={cn('text-sm font-semibold capitalize', active ? 'text-brand-700' : 'text-ink')}>{r}</span>
                        <span className="text-[11px] text-muted">{REGION_HINTS[r] ?? 'ENT region'}</span>
                        {active && (
                          <span className="absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-full bg-brand-600 text-white">
                            <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
                <p className="mt-3 text-xs text-muted">Symptoms are captured from the consultation recording in the next steps — no checklist needed here.</p>
              </fieldset>
            </section>

            <aside className="space-y-5">
              <section className={ui.panel} aria-labelledby="intake-title">
                <h2 id="intake-title" className={cn(ui.panelTitle, 'mb-3 flex items-center gap-2')}>
                  <MessageSquareQuote className="h-4 w-4 text-brand-600" aria-hidden />
                  Patient&apos;s own words
                </h2>
                {intakeComplaint ? (
                  <blockquote className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm leading-relaxed text-amber-900">
                    &ldquo;{intakeComplaint}&rdquo;
                  </blockquote>
                ) : (
                  <p className="rounded-xl border border-dashed border-line-strong bg-surface-raised p-3.5 text-xs text-muted">
                    No intake form for this visit.
                  </p>
                )}
              </section>
              {intakeMedia.length > 0 && (
                <section className={ui.panel}>
                  <h2 className={cn(ui.panelTitle, 'mb-3')}>Photos from intake</h2>
                  <ClinicalMediaPanel patientId={prefillPatient!.id!} initialMedia={intakeMedia} readOnly />
                </section>
              )}
            </aside>
          </div>
        )}

        {step.key === 'consent' && (
          <section className={cn(ui.panel, 'mx-auto max-w-3xl space-y-4')} aria-labelledby="consent-title">
            <div className={ui.panelHeader}>
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-inset ring-brand-100">
                  <ShieldCheck className="h-[18px] w-[18px]" aria-hidden />
                </span>
                <div>
                  <h2 id="consent-title" className={ui.panelTitle}>
                    Patient consent for this consultation
                  </h2>
                  <p className="mt-0.5 text-xs text-muted">Read the notice with the patient, then record what they agree to.</p>
                </div>
              </div>
            </div>
            <div className="max-h-72 overflow-y-auto rounded-xl border border-line bg-surface-raised p-4 text-ink-soft">
              <PrivacyNotice compact contactName={doctorName} />
            </div>
            <div className="space-y-2.5">
              {(
                [
                  ['data', 'Collection and use of health information for this visit (required)'],
                  ['recording', 'Recording this consultation so it can be transcribed (the audio is deleted once the transcript is ready)'],
                  ['ai', 'AI processing of the transcript to draft history, follow-up questions and summaries for doctor review (processed outside India by Google Gemini)'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className={cn(
                    'flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-sm transition',
                    consents[key] ? 'border-brand-300 bg-brand-50/60 text-ink' : 'border-line-strong bg-white text-ink-soft hover:border-brand-200',
                  )}
                >
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 rounded accent-brand-600"
                    checked={consents[key]}
                    onChange={(e) => setConsents({ ...consents, [key]: e.target.checked })}
                  />
                  {label}
                </label>
              ))}
            </div>
            <p className="text-xs text-muted">If the patient declines recording or AI processing, continue — those steps will be documented manually.</p>
          </section>
        )}

        {step.key === 'recording' && (
          <section className={ui.panel} aria-labelledby="rec-title">
            <div className={ui.panelHeader}>
              <div>
                <h2 id="rec-title" className={ui.panelTitle}>
                  Record the consultation
                </h2>
                <p className="mt-1 text-xs text-muted">
                  Record the whole visit — up to {Math.round(recorder.maxRecordingSeconds / 60)} minutes. Hindi is written in Roman script and English
                  stays English; doctor and patient are labelled as separate speakers. The audio is deleted once the transcript is ready.
                </p>
              </div>
              <span className={cn(ui.chip, ui.chipNeutral)}>State: {status}</span>
            </div>
            {!grantedConsents.recording ? (
              <p className={ui.alertWarn}>The patient did not consent to recording. Continue and document the history manually.</p>
            ) : (
              <div className="space-y-4">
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
                    <p className="text-sm text-muted">{transcript ? 'Transcript ready — you can record again if needed.' : 'Start recording when the patient is ready.'}</p>
                  )}
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {!recorder.isRecording ? (
                      <button type="button" className={ui.btnDanger} onClick={() => recorder.start()} disabled={recorder.isTranscribing || !consultationId}>
                        <span className="h-2.5 w-2.5 rounded-full bg-white" aria-hidden />
                        {transcript ? 'Record again' : 'Start recording'}
                      </button>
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
                          Stop &amp; transcribe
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
                {recorder.fallbackNote && <p className={ui.alertWarn}>{recorder.fallbackNote}</p>}
                {recorder.transcriptionStatus === 'failed' && !recorder.canRetry && (
                  <p className="text-xs text-muted">Record again, or continue and document the history manually.</p>
                )}
                {transcript ? (
                  <div>
                    <p className={ui.label}>Transcript</p>
                    <div className={cn(ui.inset, 'max-h-80 overflow-y-auto p-4 text-xs')}>
                      <TranscriptView transcript={transcript} />
                    </div>
                  </div>
                ) : (
                  !recorder.isRecording && !recorder.isTranscribing && <p className="text-center text-xs text-subtle">No transcript yet.</p>
                )}
              </div>
            )}
          </section>
        )}

        {step.key === 'history' && schema && (
          <section className="space-y-4" aria-labelledby="history-title">
            <div className={ui.panel}>
              <div className={ui.panelHeader}>
                <div>
                  <h2 id="history-title" className={ui.panelTitle}>
                    History — <span className="capitalize">{region}</span>
                  </h2>
                  <p className="mt-1 text-xs text-muted">
                    Items found by AI quote the transcript as evidence. Tick, untick and complete details — only what you confirm is kept.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {transcript && grantedConsents.ai && (
                    <button type="button" className={ui.btnSecondary} onClick={() => runExtraction('transcript')} disabled={extract.kind === 'running'}>
                      <Sparkles className="h-4 w-4" aria-hidden />
                      {extract.kind === 'running' ? 'Extracting…' : 'Re-extract from transcript'}
                    </button>
                  )}
                  {intakeComplaint && grantedConsents.ai && (
                    <button type="button" className={ui.btnGhost} onClick={() => runExtraction('intake')} disabled={extract.kind === 'running'}>
                      Extract from intake text
                    </button>
                  )}
                </div>
              </div>
              {extract.kind === 'running' && <p className={ui.alertInfo}>Reading the transcript for stated symptoms…</p>}
              {extract.kind === 'done' && (
                <p className="text-xs text-muted" role="status">
                  {extract.count
                    ? `${extract.count} symptom${extract.count === 1 ? '' : 's'} found in the ${extract.source === 'intake' ? 'intake text' : 'transcript'}.`
                    : `No symptoms were explicitly stated in the ${extract.source === 'intake' ? 'intake text' : 'transcript'}.`}
                  {extract.dropped > 0 && ` ${extract.dropped} unsupported suggestion${extract.dropped === 1 ? ' was' : 's were'} discarded.`}
                </p>
              )}
              {extract.kind === 'error' && (
                <p className={ui.alertError} role="alert">
                  {extract.message}
                </p>
              )}
              {!transcript && <p className="text-xs text-muted">No transcript — select the history manually below.</p>}
              {transcript && !grantedConsents.ai && <p className="text-xs text-muted">AI processing was not consented — select the history manually.</p>}
            </div>
            <HistoryReview
              key={`${region}:${historyVersion}`}
              schema={schema}
              detected={detected}
              onConfirm={setVerified}
              onChange={setVerified}
              hideConfirmButton
            />
          </section>
        )}

        {step.key === 'followup' && consultationId && (
          grantedConsents.ai ? (
            <FollowUpPanel consultationId={consultationId} region={region} verified={verifiedForApi} onItemsChange={setFollowUps} />
          ) : (
            <p className={cn(ui.alertWarn, 'max-w-3xl')}>
              AI processing was not consented, so no follow-up questions are generated. Continue with your own questions.
            </p>
          )
        )}

        {step.key === 'clinical' && (
          <div className="grid gap-5 lg:grid-cols-2">
            <section className={ui.panel} aria-labelledby="dx-title">
              <h2 id="dx-title" className={cn(ui.panelTitle, 'mb-4')}>
                Diagnosis *
              </h2>
              <DiagnosisPicker region={region} symptomIds={symptomIds} value={diagnosis} onChange={setDiagnosis} />
            </section>
            <section className={ui.panel} aria-labelledby="exam-title">
              <h2 id="exam-title" className={cn(ui.panelTitle, 'mb-4')}>
                Examination
              </h2>
              <textarea
                aria-labelledby="exam-title"
                className={cn(ui.textarea, 'min-h-[180px]')}
                value={examination}
                placeholder="Otoscopy / anterior rhinoscopy / oral cavity & oropharynx / neck findings…"
                onChange={(e) => setExamination(e.target.value)}
              />
            </section>
            <section className={cn(ui.panel, 'lg:col-span-2')} aria-labelledby="rx-title">
              <div className={ui.panelHeader}>
                <h2 id="rx-title" className={ui.panelTitle}>
                  Prescription
                </h2>
                <span className="text-xs text-muted">Doses are entered or confirmed by you — nothing is pre-filled.</span>
              </div>
              {patientId && <PrescriptionEditor patientId={patientId} items={prescriptions} onChange={setPrescriptions} />}
            </section>
          </div>
        )}

        {step.key === 'note' && (
          <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
            <section className={cn(ui.panel, 'space-y-3')} aria-labelledby="note-title">
              <div className={ui.panelHeader}>
                <div>
                  <h2 id="note-title" className={ui.panelTitle}>
                    Clinical note
                  </h2>
                  <p className="mt-1 text-xs text-muted">Draft for your review — edit freely before signing.</p>
                </div>
                <button type="button" className={ui.btnGhost} onClick={() => setNote(composeNote())}>
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                  Rebuild from entries
                </button>
              </div>
              <textarea
                aria-labelledby="note-title"
                className={cn(ui.textarea, 'note-display min-h-[420px]')}
                value={note}
                onChange={(e) => {
                  setNote(e.target.value)
                  setReviewed(false)
                }}
              />
              <label
                className={cn(
                  'flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-sm transition',
                  reviewed ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-line-strong bg-white text-ink-soft hover:border-emerald-200',
                )}
              >
                <input type="checkbox" className="mt-0.5 h-4 w-4 rounded accent-emerald-600" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />
                I have reviewed this note, diagnosis and prescription and confirm they are accurate. Signing locks the record.
              </label>
            </section>
            <aside className="space-y-3">
              {summary.kind === 'loading' && <div className="skeleton h-48 rounded-2xl" aria-label="Generating summary" />}
              {summary.kind === 'error' && <p className={ui.alertWarn}>{summary.message}</p>}
              {summary.kind === 'done' && (
                <VisitSummaryCard visitReport={summary.visitReport} professionalBrief={summary.professionalBrief} provider={summary.provider} />
              )}
              {patientForm.email && (
                <a
                  href={`mailto:${patientForm.email}?subject=${encodeURIComponent('Your consultation note')}&body=${encodeURIComponent(note)}`}
                  className={cn(ui.btnSecondary, 'w-full')}
                >
                  <Mail className="h-4 w-4" aria-hidden />
                  Email note to patient
                </a>
              )}
            </aside>
          </div>
        )}

        {consultationId && patientId && (
          <section className={cn(ui.panel, !showMedia && 'hidden')} aria-labelledby="media-title">
            <h2 id="media-title" className={cn(ui.panelTitle, 'mb-3')}>
              Clinical photos &amp; videos
            </h2>
            <ClinicalMediaPanel patientId={patientId} consultationId={consultationId} initialMedia={intakeMedia} />
          </section>
        )}

        <div className="sticky bottom-0 -mx-4 flex items-center justify-between border-t border-line bg-white/85 px-4 py-3 backdrop-blur-xl lg:-mx-8 lg:px-8">
          <button
            type="button"
            className={ui.btnSecondary}
            disabled={stepIndex === 0 || saving || recorder.isRecording}
            onClick={() => {
              setError(null)
              setStepIndex((i) => Math.max(0, i - 1))
            }}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Back
          </button>
          <p className="hidden text-xs text-muted sm:block">
            {step.label} · {stepIndex + 1} / {STEPS.length}
          </p>
          {step.key !== 'note' ? (
            <button type="button" className={ui.btnPrimary} onClick={goNext} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
              {saving ? 'Saving…' : 'Continue'}
              {!saving && <ArrowRight className="h-4 w-4" aria-hidden />}
            </button>
          ) : (
            <button type="button" className="btn-success" onClick={finish} disabled={saving || !reviewed}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <PenLine className="h-4 w-4" aria-hidden />}
              {saving ? 'Signing…' : 'Sign & finalize'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
