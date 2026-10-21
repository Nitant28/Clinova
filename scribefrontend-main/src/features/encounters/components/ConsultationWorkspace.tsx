'use client'

import React, { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  BadgeCheck,
  Check,
  ChevronRight,
  FileText,
  History,
  Image as ImageIcon,
  LayoutPanelLeft,
  Loader2,
  Mic,
  NotebookPen,
  Pause,
  PencilLine,
  PenLine,
  Pill,
  Play,
  Plus,
  Printer,
  RotateCcw,
  Save,
  ShieldAlert,
  Sparkles,
  Square,
  X,
} from 'lucide-react'
import { useAudioRecorder } from '@/features/voice/hooks/useAudioRecorder'
import TranscriptView from '@/components/clinical/TranscriptView'
import { analysisTextFromStoredTranscript } from '@/lib/transcript/document'
import DiagnosisPicker, { type DiagnosisValue } from '@/features/investigations/components/DiagnosisPicker'
import { formatIcdCode } from '@/features/investigations/components/DiagnosisSearch'
import PrescriptionEditor from '@/features/medications/components/PrescriptionEditor'
import {
  incompletePrescriptions,
  parsePrescriptions,
  serializePrescriptions,
  type PrescriptionItem,
} from '@/features/medications/prescription'
import FollowUpPanel from '@/features/followup/components/FollowUpPanel'
import { StatusPill } from '@/components/ui/StatusPill'
import { Avatar } from '@/components/ui/Avatar'
import { ClinicalReportDocument } from '@/features/summaries/components/ClinicalReportDocument'
import ClinicalMediaPanel from '@/features/documents/components/ClinicalMediaPanel'
import { ui } from '@/components/ui/clinical-theme'
import { cn } from '@/lib/utils'
import { formatDob, formatPatientAge } from '@/lib/clinical/age'
import { isValidStateTransition } from '@/lib/clinical/consultation-state'
import { ANATOMICAL_REGIONS, type AnatomicalRegion } from '@/features/questionnaire/schemas'
import type { ConsultationState } from '@/types/database'

export interface PatientData {
  id: string
  full_name?: string | null
  patient_number?: number | null
  age?: number | null
  date_of_birth?: string | null
  gender?: string | null
  phone?: string | null
  email?: string | null
  address?: string | null
  emergency_contact?: string | null
  chief_complaint?: string | null
  symptoms_description?: string | null
  prior_treatment?: string | null
  reported_medications?: string | null
  known_allergies?: string | null
}

export interface ConsultationData {
  id: string
  clinic_id: string
  patient_id: string
  status: ConsultationState
  chief_complaint?: string | null
  history_text?: string | null
  examination_text?: string | null
  diagnosis_code?: string | null
  diagnosis_name?: string | null
  diagnosis_source?: string | null
  diagnosis_status?: 'working' | 'confirmed' | null
  current_medications?: string | null
  clinical_notes?: string | null
  final_conclusion?: string | null
  note_text?: string | null
  transcript_text?: string | null
  ai_summary?: string | null
  professional_brief?: string | null
  summary_provider?: string | null
  region?: AnatomicalRegion | null
  finalized_at?: string | null
  consultation_date: string
}

export interface MediaData {
  id: string
  file_name: string | null
  mime_type: string | null
  document_type?: string | null
  source?: string | null
  created_at?: string
}

export interface PastConsultation {
  id: string
  consultation_date: string
  diagnosis_name?: string | null
  diagnosis_code?: string | null
  status: string
}

interface Props {
  consultation: ConsultationData
  patient: PatientData
  media: MediaData[]
  pastConsultations: PastConsultation[]
  doctorName: string
  clinicName: string
  queueToken: string
}

type SafetyAlert = { type: 'danger' | 'warning'; message: string; title: string }

function formatDateTime(value: string | null | undefined) {
  if (!value) return ''
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
}

export default function ConsultationWorkspace({
  consultation: initialConsultation,
  patient,
  media = [],
  pastConsultations = [],
  doctorName,
  clinicName,
  queueToken,
}: Props) {
  const router = useRouter()
  const [consultation, setConsultation] = useState<ConsultationData>(initialConsultation)
  const [status, setStatus] = useState<ConsultationState>(initialConsultation.status)
  const locked = status === 'COMPLETED'
  const [isSaving, setIsSaving] = useState(false)
  const [saveSuccess, setSaveSuccess] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'workspace' | 'report'>('workspace')

  const [region, setRegion] = useState<AnatomicalRegion | null>(initialConsultation.region ?? null)
  const [diagnosis, setDiagnosis] = useState<DiagnosisValue>({
    code: initialConsultation.diagnosis_code || '',
    name: initialConsultation.diagnosis_name || '',
    source: (initialConsultation.diagnosis_source as DiagnosisValue['source']) ?? null,
    status: initialConsultation.diagnosis_status ?? null,
  })
  const [examinationText, setExaminationText] = useState(initialConsultation.examination_text || '')
  const [clinicalNotes, setClinicalNotes] = useState(initialConsultation.clinical_notes || initialConsultation.note_text || '')
  const [aiSummary, setAiSummary] = useState(initialConsultation.ai_summary || '')
  const [isAiLoading, setIsAiLoading] = useState(false)
  const [transcriptEdit, setTranscriptEdit] = useState(initialConsultation.transcript_text || '')
  const [isEditingTranscript, setIsEditingTranscript] = useState(false)
  const [prescriptions, setPrescriptions] = useState<PrescriptionItem[]>(() => parsePrescriptions(initialConsultation.current_medications))
  const [consentNeeded, setConsentNeeded] = useState<null | 'recording' | 'ai'>(null)
  const [consentChecked, setConsentChecked] = useState(false)
  const [safetyAlerts, setSafetyAlerts] = useState<SafetyAlert[]>([])
  const [isCheckingSafety, setIsCheckingSafety] = useState(false)

  const allergies = patient.known_allergies?.trim() || null
  const ageLabel = formatPatientAge(patient)

  const recorder = useAudioRecorder({
    patientId: patient.id,
    consultationId: consultation.id,
    onError: (msg) => setErrorMessage(`Voice recording: ${msg}`),
    onTranscribed: (text) => {
      setTranscriptEdit(text)
      setConsultation((prev) => ({ ...prev, transcript_text: text }))
    },
  })

  useEffect(() => {
    if (recorder.lastErrorCode === 'consent_required') setConsentNeeded('recording')
  }, [recorder.lastErrorCode])

  // Drug-safety checks (deterministic rules) whenever the prescription list changes.
  const medKey = useMemo(() => prescriptions.map((p) => `${p.name}|${p.composition ?? ''}`).join(';'), [prescriptions])
  useEffect(() => {
    if (!medKey) {
      setSafetyAlerts([])
      return
    }
    let mounted = true
    const timer = setTimeout(async () => {
      setIsCheckingSafety(true)
      const alerts: SafetyAlert[] = []
      const medNames = prescriptions.map((m) => [m.name, m.composition].filter(Boolean).join(' '))
      try {
        const [interRes, comorbRes] = await Promise.all([
          fetch('/api/safety/drug-interactions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ medications: medNames, allergies: allergies ? [allergies] : [] }),
          }),
          fetch('/api/safety/comorbidity-check', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              conditions: [patient.chief_complaint, patient.prior_treatment].filter(Boolean),
              medications: medNames,
              allergies: allergies ? [allergies] : [],
            }),
          }),
        ])
        if (interRes.ok) {
          const data = await interRes.json()
          ;(data.warnings ?? []).forEach((w: string) => alerts.push({ type: 'danger', title: 'Drug safety warning', message: w }))
          ;(data.interactions ?? []).forEach((item: { pair?: string[]; drugs?: string[]; severity: string; description: string }) =>
            alerts.push({
              type: item.severity === 'major' || item.severity === 'severe' ? 'danger' : 'warning',
              title: `Interaction: ${(item.pair ?? item.drugs ?? []).join(' + ')}`,
              message: item.description,
            }),
          )
        }
        if (comorbRes.ok) {
          const data = await comorbRes.json()
          ;(data.alerts ?? []).forEach((a: { condition: string; medication: string; severity: string; warning: string }) =>
            alerts.push({ type: a.severity === 'severe' ? 'danger' : 'warning', title: `${a.medication} with ${a.condition}`, message: a.warning }),
          )
        }
      } catch {
        alerts.push({ type: 'warning', title: 'Safety check unavailable', message: 'Automated drug checks could not run. Review interactions manually.' })
      } finally {
        if (mounted) {
          setSafetyAlerts(alerts)
          setIsCheckingSafety(false)
        }
      }
    }, 400)
    return () => {
      mounted = false
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [medKey, allergies])

  async function patch(body: Record<string, unknown>) {
    const res = await fetch(`/api/consultations/${consultation.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || 'Failed to update consultation')
    if (data.consultation) {
      setConsultation(data.consultation)
      if (data.consultation.status) setStatus(data.consultation.status)
    }
    return data
  }

  async function saveConsultation(newStatus?: ConsultationState) {
    if (isSaving || locked) return
    setIsSaving(true)
    setErrorMessage(null)
    setSaveSuccess(false)
    try {
      // The state machine only signs from CLINICAL_ENTRY / DOCTOR_REVIEW; step through CLINICAL_ENTRY when needed
      // (e.g. right after transcription the consultation is PROCESSING).
      if (newStatus === 'COMPLETED' && status !== 'CLINICAL_ENTRY' && status !== 'DOCTOR_REVIEW') {
        if (!isValidStateTransition(status, 'CLINICAL_ENTRY')) {
          throw new Error(`This consultation cannot be signed from state ${status}.`)
        }
        await patch({ status: 'CLINICAL_ENTRY' })
      }
      await patch({
        region,
        diagnosis_code: diagnosis.code || null,
        diagnosis_name: diagnosis.name || null,
        diagnosis_source: diagnosis.source,
        diagnosis_status: diagnosis.status,
        examination_text: examinationText || null,
        clinical_notes: clinicalNotes || null,
        note_text: clinicalNotes || null,
        ai_summary: aiSummary || null,
        current_medications: serializePrescriptions(prescriptions),
        ...(newStatus === 'COMPLETED' ? {} : { transcript_text: transcriptEdit || null }),
        ...(newStatus ? { status: newStatus } : {}),
      })
      setSaveSuccess(true)
      setTimeout(() => setSaveSuccess(false), 3000)
      if (newStatus === 'COMPLETED') router.refresh()
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not save consultation')
    } finally {
      setIsSaving(false)
    }
  }

  async function finalizeConsultation() {
    if (!diagnosis.code || !diagnosis.name) return setErrorMessage('Select a diagnosis before signing.')
    if (!diagnosis.status) return setErrorMessage('Mark the diagnosis as working or confirmed before signing.')
    if (!clinicalNotes.trim()) return setErrorMessage('Add the clinical notes before signing.')
    const incomplete = incompletePrescriptions(prescriptions)
    if (incomplete.length) return setErrorMessage(`Enter dose and frequency for: ${incomplete.map((i) => i.name).join(', ')}`)
    if (
      !window.confirm(
        'Sign and finalize this consultation? The record becomes read-only and the raw transcript is deleted per the retention policy.',
      )
    )
      return
    await saveConsultation('COMPLETED')
  }

  async function recordConsent(kind: 'recording' | 'ai') {
    setErrorMessage(null)
    try {
      const res = await fetch('/api/consents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId: patient.id,
          consultationId: consultation.id,
          types: kind === 'recording' ? ['CONSULTATION_RECORDING'] : ['AI_PROCESSING'],
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Could not record consent')
      setConsentNeeded(null)
      setConsentChecked(false)
      if (kind === 'recording' && recorder.canRetry) void recorder.retry()
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not record consent')
    }
  }

  async function triggerAiAnalysis() {
    const stored = transcriptEdit || recorder.transcript || ''
    const textToAnalyze = stored ? analysisTextFromStoredTranscript(stored) : ''
    if (!textToAnalyze.trim()) {
      setErrorMessage('Record or paste a transcript before generating a clinical draft.')
      return
    }
    setIsAiLoading(true)
    setErrorMessage(null)
    try {
      const res = await fetch('/api/ai/analyze-consultation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patientId: patient.id, consultationId: consultation.id, transcript: textToAnalyze }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        if (data.code === 'consent_required') setConsentNeeded('ai')
        throw new Error(data.error || 'AI clinical analysis unavailable')
      }
      setAiSummary(data.analysis)
      await patch({ ai_summary: data.analysis }).catch(() => {})
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'AI analysis failed')
    } finally {
      setIsAiLoading(false)
    }
  }

  function appendAiToNotes() {
    if (!aiSummary) return
    const block = `--- AI DRAFT (inserted by doctor — edit and verify before signing) ---\n${aiSummary}`
    setClinicalNotes((prev) => (prev ? `${prev}\n\n${block}` : block))
  }

  const diagnosisLine = diagnosis.code ? `${diagnosis.name} (ICD-10 ${formatIcdCode(diagnosis.code)})` : null

  return (
    <div className="page animate-fade-in-up">
      <nav aria-label="Breadcrumb" className="mb-3 flex flex-wrap items-center gap-1.5 text-xs text-muted">
        <Link href="/consultations" className="font-medium hover:text-brand-700">
          Consultations
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-subtle" aria-hidden />
        <span className="text-ink-soft">{patient.full_name || 'Consultation'}</span>
      </nav>
      <header className="mb-6 flex flex-col justify-between gap-5 xl:flex-row xl:items-center">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-4">
            <Avatar name={patient.full_name || 'Patient'} size="lg" />
            <div className="min-w-0 flex-1">
              <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 font-display text-2xl font-bold tracking-tight text-ink">
                <span className="truncate">{patient.full_name || 'Patient consultation'}</span>
                {ageLabel && <span className="text-base font-medium text-muted">{ageLabel}</span>}
                <StatusPill status={status} />
              </h1>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                <span className="badge-blue font-mono">Token {queueToken}</span>
                <span>Dr. {doctorName.replace(/^Dr\.?\s*/i, '')}</span>
                <span aria-hidden>·</span>
                <span>{clinicName}</span>
                <span aria-hidden>·</span>
                <span>{formatDateTime(consultation.consultation_date)}</span>
                {locked && consultation.finalized_at && (
                  <>
                    <span aria-hidden>·</span>
                    <span>Signed {formatDateTime(consultation.finalized_at)}</span>
                  </>
                )}
              </p>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-xl border border-line-strong bg-white p-1 shadow-card" role="tablist" aria-label="View">
            {(
              [
                ['workspace', 'Workspace', LayoutPanelLeft],
                ['report', 'Report preview', FileText],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeTab === key}
                onClick={() => setActiveTab(key)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition',
                  activeTab === key ? 'bg-brand-600 text-white shadow-sm' : 'text-muted hover:text-brand-700',
                )}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden />
                {label}
              </button>
            ))}
          </div>
          {!locked ? (
            <>
              <button type="button" onClick={() => saveConsultation()} disabled={isSaving} className={ui.btnSecondary}>
                {isSaving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : saveSuccess ? <Check className="h-4 w-4 text-emerald-600" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />}
                {isSaving ? 'Saving…' : saveSuccess ? 'Saved' : 'Save draft'}
              </button>
              <button type="button" onClick={finalizeConsultation} disabled={isSaving} className="btn-success">
                <PenLine className="h-4 w-4" aria-hidden />
                Sign &amp; finalize
              </button>
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700">
              <BadgeCheck className="h-4 w-4" aria-hidden />
              Signed — read-only
            </span>
          )}
        </div>
      </header>

      <div className="space-y-4">
        {errorMessage && (
          <div className={cn(ui.alertError, 'flex items-center justify-between gap-4')} role="alert">
            <span className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden />
              {errorMessage}
            </span>
            <button type="button" onClick={() => setErrorMessage(null)} className="btn-icon h-7 w-7 text-rose-600 hover:bg-rose-100 hover:text-rose-800" aria-label="Dismiss error">
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
        )}

        {consentNeeded && !locked && (
          <div className={cn(ui.alertWarn, 'space-y-3')} role="alert">
            <p className="flex items-center gap-2 font-semibold">
              <ShieldAlert className="h-4 w-4 text-amber-600" aria-hidden />
              {consentNeeded === 'recording'
                ? 'Recording consent has not been recorded for this patient.'
                : 'AI-processing consent has not been recorded for this patient.'}
            </p>
            <label className="flex items-start gap-2 text-xs">
              <input type="checkbox" className="mt-0.5 rounded accent-amber-600" checked={consentChecked} onChange={(e) => setConsentChecked(e.target.checked)} />
              {consentNeeded === 'recording'
                ? 'I have explained and the patient agrees to this consultation being recorded for transcription.'
                : 'I have explained and the patient agrees to AI processing of the transcript (processed outside India) for draft documentation.'}
            </label>
            <div className="flex gap-2">
              <button type="button" className={cn(ui.btnSecondary, 'btn-sm')} disabled={!consentChecked} onClick={() => recordConsent(consentNeeded)}>
                Record consent
              </button>
              <button type="button" className={ui.btnGhost} onClick={() => setConsentNeeded(null)}>
                Not now
              </button>
            </div>
          </div>
        )}
      </div>

      {activeTab === 'report' ? (
        <div className="mx-auto mt-2 max-w-4xl space-y-4">
          <ClinicalReportDocument
            clinicName={clinicName}
            doctorName={doctorName}
            signed={locked}
            signedAt={consultation.finalized_at ?? null}
            consultationDate={consultation.consultation_date}
            queueToken={queueToken}
            patient={{
              name: patient.full_name || 'Patient',
              ageLabel: ageLabel || null,
              dobLabel: formatDob(patient.date_of_birth) ?? null,
              gender: patient.gender ?? null,
              phone: patient.phone ?? null,
              allergies,
            }}
            complaint={patient.chief_complaint || consultation.chief_complaint || null}
            examination={examinationText || null}
            diagnosis={{ name: diagnosis.name || null, code: diagnosis.code || null, status: diagnosis.status }}
            prescriptions={prescriptions}
            note={clinicalNotes || null}
          />
          <div className="flex justify-end print:hidden">
            <button type="button" onClick={() => window.print()} className={ui.btnSecondary}>
              <Printer className="h-4 w-4" aria-hidden />
              Print / save PDF
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-2 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-5">
            <section className={ui.panel} aria-labelledby="pt-title">
              <div className={ui.panelHeader}>
                <h2 id="pt-title" className={ui.panelTitle}>
                  Patient &amp; intake
                </h2>
                <Link href={`/patients/${patient.id}`} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700">
                  View chart
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              </div>
              {allergies && (
                <p className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
                  Allergy: {allergies}
                </p>
              )}
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <div>
                  <dt className="text-[11px] font-medium text-muted">Age / DOB</dt>
                  <dd className="font-medium text-ink">{[ageLabel, formatDob(patient.date_of_birth)].filter(Boolean).join(' · ') || 'Not recorded'}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium text-muted">Gender</dt>
                  <dd className="font-medium capitalize text-ink">{patient.gender || 'Not recorded'}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium text-muted">Phone</dt>
                  <dd className="font-mono text-ink-soft">{patient.phone || 'Not recorded'}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium text-muted">Emergency contact</dt>
                  <dd className="text-ink-soft">{patient.emergency_contact || 'Not recorded'}</dd>
                </div>
              </dl>
              <div className="mt-4 space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-3.5">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-amber-700">Patient&apos;s own words</span>
                <p className="text-sm leading-relaxed text-amber-950">{patient.chief_complaint || consultation.chief_complaint || 'No complaint stated'}</p>
                {patient.symptoms_description && <p className="text-xs text-amber-900/80">{patient.symptoms_description}</p>}
              </div>
              <dl className="mt-4 space-y-3 border-t border-line pt-4 text-sm">
                <div>
                  <dt className="text-[11px] font-medium text-muted">Prior treatment (patient-reported)</dt>
                  <dd className="text-ink-soft">{patient.prior_treatment || 'Not reported'}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium text-muted">Current medications (patient-reported)</dt>
                  <dd className="text-ink-soft">{patient.reported_medications || 'Not reported'}</dd>
                </div>
                {!allergies && (
                  <div>
                    <dt className="text-[11px] font-medium text-muted">Known allergies (patient-reported)</dt>
                    <dd className="text-muted">Not reported — ask the patient</dd>
                  </div>
                )}
              </dl>
            </section>

            <section className={ui.panel} aria-labelledby="rec-title">
              <div className={ui.panelHeader}>
                <h2 id="rec-title" className={cn(ui.panelTitle, 'flex items-center gap-2')}>
                  <Mic className="h-4 w-4 text-brand-600" aria-hidden />
                  Recording &amp; transcript
                </h2>
                <div className="flex items-center gap-1.5 text-xs" aria-live="polite">
                  {recorder.isRecording && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                      <span className={cn('h-2 w-2 rounded-full bg-rose-500', !recorder.isPaused && 'animate-pulse')} />
                      {recorder.isPaused ? 'Paused' : 'Recording'} · <span className="tabular-nums">{recorder.formatElapsed(recorder.elapsed)}</span>
                    </span>
                  )}
                  {recorder.isTranscribing && (
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-brand-700">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                      {recorder.progressNote ?? 'Transcribing…'}
                    </span>
                  )}
                  {recorder.transcriptionStatus === 'failed' && <span className="text-[11px] font-medium text-rose-700">Transcription failed</span>}
                </div>
              </div>

              {!locked && (
                <div className="flex flex-wrap items-center gap-2">
                  {!recorder.isRecording ? (
                    <button type="button" onClick={recorder.start} disabled={recorder.isTranscribing} className={ui.btnDanger}>
                      <span className="h-2.5 w-2.5 rounded-full bg-white" aria-hidden />
                      {transcriptEdit ? 'Record again' : 'Start recording'}
                    </button>
                  ) : (
                    <>
                      <button type="button" onClick={recorder.isPaused ? recorder.resume : recorder.pause} className={ui.btnSecondary}>
                        {recorder.isPaused ? <Play className="h-4 w-4" aria-hidden /> : <Pause className="h-4 w-4" aria-hidden />}
                        {recorder.isPaused ? 'Resume' : 'Pause'}
                      </button>
                      <button type="button" onClick={recorder.stop} className={ui.btnPrimary}>
                        <Square className="h-3.5 w-3.5 fill-current" aria-hidden />
                        Stop &amp; transcribe
                      </button>
                    </>
                  )}
                  {recorder.canRetry && !recorder.isTranscribing && (
                    <button type="button" className={ui.btnSecondary} onClick={() => recorder.retry()}>
                      <RotateCcw className="h-4 w-4" aria-hidden />
                      Retry
                    </button>
                  )}
                  {transcriptEdit && (
                    <button type="button" onClick={triggerAiAnalysis} disabled={isAiLoading} className={cn(ui.btnPrimary, 'ml-auto')}>
                      {isAiLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="h-4 w-4" aria-hidden />}
                      {isAiLoading ? 'Analysing…' : 'Generate clinical draft'}
                    </button>
                  )}
                </div>
              )}
              {recorder.fallbackNote && <p className={cn(ui.alertWarn, 'mt-3')}>{recorder.fallbackNote}</p>}

              <div className={cn('space-y-2', !locked && 'mt-4 border-t border-line pt-4')}>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Transcript</span>
                  {transcriptEdit && !locked && (
                    <button type="button" onClick={() => setIsEditingTranscript(!isEditingTranscript)} className={ui.btnGhost}>
                      <PencilLine className="h-3.5 w-3.5" aria-hidden />
                      {isEditingTranscript ? 'Done editing' : 'Edit transcript'}
                    </button>
                  )}
                </div>
                {transcriptEdit ? (
                  <div className={cn(ui.inset, 'max-h-72 overflow-y-auto p-3.5 text-xs')}>
                    <TranscriptView transcript={transcriptEdit} editable={isEditingTranscript && !locked} onChange={setTranscriptEdit} />
                  </div>
                ) : (
                  <p className="rounded-xl border border-dashed border-line-strong bg-surface-raised p-4 text-center text-xs text-muted">
                    {locked
                      ? 'The raw transcript was deleted when this consultation was signed.'
                      : recorder.isTranscribing
                        ? 'Transcribing recording…'
                        : 'No transcript yet. Start recording to capture the consultation.'}
                  </p>
                )}
              </div>
            </section>

            {!locked && (transcriptEdit || consultation.transcript_text) && (
              <FollowUpPanel
                key={`${consultation.id}:${region ?? 'none'}`}
                consultationId={consultation.id}
                region={region}
                verified={[]}
                autoGenerate={false}
              />
            )}

            {aiSummary && (
              <section className={cn(ui.panel, 'space-y-3 border-violet-200')} aria-labelledby="ai-title">
                <div className="flex items-center justify-between">
                  <h3 id="ai-title" className={cn(ui.panelTitle, 'flex items-center gap-2')}>
                    <Sparkles className="h-4 w-4 text-violet-600" aria-hidden />
                    AI clinical draft
                  </h3>
                  {!locked && (
                    <button type="button" onClick={appendAiToNotes} className={ui.btnGhost}>
                      <Plus className="h-3.5 w-3.5" aria-hidden />
                      Insert into notes
                    </button>
                  )}
                </div>
                <p className="rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-2.5 text-xs text-violet-900">
                  <strong className="font-semibold">Requires doctor verification.</strong> Never copied into the record automatically.
                </p>
                <div className={cn(ui.inset, 'max-h-64 overflow-y-auto whitespace-pre-wrap p-3.5 text-xs leading-relaxed text-ink-soft')}>{aiSummary}</div>
              </section>
            )}

            <section className={ui.panel} aria-labelledby="media-title">
              <h2 id="media-title" className={cn(ui.panelTitle, 'mb-3 flex items-center gap-2')}>
                <ImageIcon className="h-4 w-4 text-brand-600" aria-hidden />
                Clinical photos &amp; videos
              </h2>
              <ClinicalMediaPanel patientId={patient.id} consultationId={initialConsultation.id} initialMedia={media} readOnly={locked} />
            </section>
          </div>

          <div className="space-y-6 lg:col-span-7">
            <section className={ui.panel} aria-labelledby="dx-title">
              <div className={ui.panelHeader}>
                <h2 id="dx-title" className={ui.panelTitle}>
                  Diagnosis *
                </h2>
                <div className="inline-flex rounded-lg border border-line-strong bg-surface-raised p-0.5" role="radiogroup" aria-label="Anatomical region">
                  {ANATOMICAL_REGIONS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      role="radio"
                      aria-checked={region === r}
                      disabled={locked}
                      onClick={() => setRegion(r)}
                      className={cn(
                        'rounded-md px-2.5 py-1 text-xs font-semibold capitalize transition disabled:cursor-not-allowed',
                        region === r ? 'bg-white text-brand-700 shadow-sm ring-1 ring-line' : 'text-muted hover:text-ink',
                      )}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
              <DiagnosisPicker region={region} symptomIds={[]} value={diagnosis} onChange={setDiagnosis} disabled={locked} />
              {diagnosisLine && (
                <p className="mt-3 text-xs text-muted">
                  Recording as <span className="font-medium text-ink-soft">{diagnosisLine}</span>
                  {diagnosis.status ? ` · ${diagnosis.status}` : ''}
                </p>
              )}
            </section>

            <section className={ui.panel} aria-labelledby="rx-title">
              <div className={ui.panelHeader}>
                <h2 id="rx-title" className={cn(ui.panelTitle, 'flex items-center gap-2')}>
                  <Pill className="h-4 w-4 text-brand-600" aria-hidden />
                  Prescription &amp; safety checks
                </h2>
                {isCheckingSafety && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-muted">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                    Checking safety…
                  </span>
                )}
              </div>
              {safetyAlerts.length > 0 && (
                <ul className="mb-4 space-y-2" aria-label="Safety alerts">
                  {safetyAlerts.map((alert, idx) => (
                    <li key={idx} className={cn(alert.type === 'danger' ? ui.alertError : ui.alertWarn, 'flex items-start gap-2.5')}>
                      <AlertTriangle className={cn('mt-0.5 h-4 w-4 shrink-0', alert.type === 'danger' ? 'text-rose-600' : 'text-amber-600')} aria-hidden />
                      <span>
                        <strong className="block font-semibold">{alert.title}</strong>
                        <span className="text-xs leading-relaxed">{alert.message}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <PrescriptionEditor patientId={patient.id} items={prescriptions} onChange={setPrescriptions} disabled={locked} />
            </section>

            <section className={ui.panel} aria-labelledby="notes-title">
              <div className={ui.panelHeader}>
                <h2 id="notes-title" className={cn(ui.panelTitle, 'flex items-center gap-2')}>
                  <NotebookPen className="h-4 w-4 text-brand-600" aria-hidden />
                  Examination &amp; clinical notes
                </h2>
                <span className="text-[11px] text-muted">Physician-authored · never overwritten by AI</span>
              </div>
              <div className="space-y-4">
                <div>
                  <label htmlFor="ws-exam" className={ui.label}>
                    Examination
                  </label>
                  <textarea
                    id="ws-exam"
                    value={examinationText}
                    disabled={locked}
                    onChange={(e) => setExaminationText(e.target.value)}
                    rows={3}
                    className={ui.textarea}
                    placeholder="Otoscopy / anterior rhinoscopy / oropharynx / neck findings…"
                  />
                </div>
                <div>
                  <label htmlFor="ws-notes" className={ui.label}>
                    Clinical notes, assessment &amp; plan *
                  </label>
                  <textarea
                    id="ws-notes"
                    value={clinicalNotes}
                    disabled={locked}
                    onChange={(e) => setClinicalNotes(e.target.value)}
                    rows={8}
                    className={ui.textarea}
                    placeholder="Findings, assessment, follow-up instructions and counselling…"
                  />
                </div>
              </div>
            </section>

            {pastConsultations.length > 0 && (
              <section className={ui.panel} aria-labelledby="past-title">
                <h3 id="past-title" className={cn(ui.panelTitle, 'mb-2 flex items-center gap-2')}>
                  <History className="h-4 w-4 text-brand-600" aria-hidden />
                  Past consultations
                  <span className="badge-gray">{pastConsultations.length}</span>
                </h3>
                <ul className="divide-y divide-line">
                  {pastConsultations.map((past) => (
                    <li key={past.id}>
                      <Link
                        href={`/consultations/${past.id}`}
                        className="group -mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 transition hover:bg-brand-50/50"
                      >
                        <div className="min-w-0">
                          <span className="block truncate text-sm font-medium text-ink">{past.diagnosis_name || 'ENT consultation'}</span>
                          <span className="block text-[11px] text-muted">{formatDateTime(past.consultation_date)}</span>
                        </div>
                        <span className="flex items-center gap-2">
                          <StatusPill status={past.status} />
                          <ChevronRight className="h-4 w-4 text-subtle transition group-hover:translate-x-0.5 group-hover:text-brand-600" aria-hidden />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
