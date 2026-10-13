'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { cn } from '@/lib/utils'
import { HISTORY_SCHEMAS } from '@/features/questionnaire/schemas'
import HistoryReview from '@/features/questionnaire/components/HistoryReview'
import { useAudioRecorder } from '@/features/voice/hooks/useAudioRecorder'
import TranscriptView from '@/components/clinical/TranscriptView'
import { analysisTextFromStoredTranscript } from '@/lib/transcript/document'
import DiagnosisSearch from '@/features/investigations/components/DiagnosisSearch'
import { differentialsFor } from '@/features/investigations/data/ent-differentials'
import MedicationAutocomplete, { type MedicationResult } from '@/features/medications/components/MedicationAutocomplete'
import { generateNoteText } from '@/features/summaries/services/consultation-note'
import { VisitSummaryCard } from '@/features/summaries/components/VisitSummaryCard'
import PatientPhotos from '@/features/documents/components/PatientPhotos'
import PrivacyNotice from '@/features/consent/components/PrivacyNotice'
import type { ConsultationState } from '@/types/database'

const STEPS = [
  { key: 'patient', label: 'Patient' },
  { key: 'consent', label: 'Consent' },
  { key: 'recording', label: 'Recording' },
  { key: 'history', label: 'History' },
  { key: 'clinical', label: 'Clinical' },
  { key: 'note', label: 'Note' },
] as const

type PrefillPatient = {
  id?: string
  full_name?: string | null
  age?: number | null
  gender?: string | null
  phone?: string | null
  email?: string | null
  chief_complaint?: string | null
} | null

type PrefillMedia = {
  id: string
  file_name: string | null
  mime_type: string | null
  storage_path: string
}

type Props = {
  doctorId: string
  doctorName: string
  clinicId: string
  prefillPatient?: PrefillPatient
  intakeMedia?: PrefillMedia[]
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
    throw new Error(message)
  }
  return json as T
}

export default function ConsultationWizard({
  doctorName,
  prefillPatient,
  intakeMedia = [],
}: Props) {
  const router = useRouter()
  const inFlight = useRef(false)
  const [stepIndex, setStepIndex] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [patientId, setPatientId] = useState<string | null>(prefillPatient?.id ?? null)
  const [consultationId, setConsultationId] = useState<string | null>(null)
  const consultationIdRef = useRef<string | null>(null)
  const [status, setStatus] = useState<ConsultationState>('CREATED')
  const [dataConsent, setDataConsent] = useState(false)
  const [recordingConsent, setRecordingConsent] = useState(false)
  const [aiConsent, setAiConsent] = useState(false)
  const [patientForm, setPatientForm] = useState({
    full_name: prefillPatient?.full_name ?? '',
    age: prefillPatient?.age ? String(prefillPatient.age) : '',
    gender: (prefillPatient?.gender ?? '') as '' | 'male' | 'female' | 'other',
    phone: prefillPatient?.phone ?? '',
    email: prefillPatient?.email ?? '',
    chief_complaint: prefillPatient?.chief_complaint ?? '',
  })
  const [region, setRegion] = useState<'ear' | 'nose'>('ear')
  const [presentingIds, setPresentingIds] = useState<string[]>([])
  const [detected, setDetected] = useState<{ symptom_id: string; evidence: string; details: Record<string, string | null> }[]>([])
  const [verified, setVerified] = useState(detected)
  const [extracting, setExtracting] = useState(false)
  const [diagnosisCode, setDiagnosisCode] = useState('')
  const [diagnosisName, setDiagnosisName] = useState('')
  const [medications, setMedications] = useState('')
  const [examination, setExamination] = useState('')
  const [note, setNote] = useState('')
  const [visitReport, setVisitReport] = useState('')
  const [professionalBrief, setProfessionalBrief] = useState('')
  const [summaryProvider, setSummaryProvider] = useState<string | null>(null)

  const schema = HISTORY_SCHEMAS[region]
  const recorder = useAudioRecorder({
    patientId,
    consultationId,
    onError: (message) => setError(message),
  })
  const step = STEPS[stepIndex]

  async function patchConsultation(body: Record<string, unknown>, idOverride?: string) {
    const id = idOverride ?? consultationIdRef.current ?? consultationId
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
      const created = await api<{ patient: { id: string } }>('/api/patients', {
        method: 'POST',
        body: JSON.stringify({
          fullName: patientForm.full_name.trim(),
          age: patientForm.age ? Number(patientForm.age) : undefined,
          gender: patientForm.gender || undefined,
          phone: patientForm.phone.trim() || undefined,
          email: patientForm.email.trim() || undefined,
          chiefComplaint: patientForm.chief_complaint.trim() || undefined,
        }),
      })
      pid = created.patient.id
      setPatientId(pid)
    }

    let cid = consultationId
    if (!cid) {
      const created = await api<{ consultation: { id: string; status: ConsultationState } }>('/api/consultations', {
        method: 'POST',
        body: JSON.stringify({
          patientId: pid,
          chiefComplaint: patientForm.chief_complaint.trim() || undefined,
        }),
      })
      cid = created.consultation.id
      consultationIdRef.current = cid
      setConsultationId(cid)
      setStatus(created.consultation.status)
      await patchConsultation({ status: 'CONSENT_PENDING' }, cid)
      setStatus('CONSENT_PENDING')
    }
    return { patientId: pid, consultationId: cid }
  }

  async function goNext() {
    if (inFlight.current) return
    inFlight.current = true
    setError(null)
    setSaving(true)
    try {
      if (step.key === 'patient') {
        if (!patientForm.full_name.trim()) throw new Error('Patient name is required')
        const labels = (HISTORY_SCHEMAS[region]?.chief_complaints ?? [])
          .filter((s) => presentingIds.includes(s.id))
          .map((s) => s.label)
        if (!labels.length) throw new Error('Select at least one presenting complaint')
        const chief = labels.join('; ')
        patientForm.chief_complaint = chief
        setPatientForm((prev) => ({ ...prev, chief_complaint: chief }))
        setDetected(presentingIds.map((id) => ({ symptom_id: id, evidence: '', details: {} })))
        setVerified(presentingIds.map((id) => ({ symptom_id: id, evidence: '', details: {} })))
        await ensureRecords()
      }
      if (step.key === 'consent') {
        if (!dataConsent || !recordingConsent || !aiConsent) {
          throw new Error('All required consents must be granted before continuing')
        }
        if (!patientId) throw new Error('Patient record is missing')
        await api('/api/consents', {
          method: 'POST',
          body: JSON.stringify({
            patientId,
            types: ['PATIENT_DATA_COLLECTION', 'CONSULTATION_RECORDING', 'CLINICAL_DOCUMENTATION', 'AI_PROCESSING'],
          }),
        })
        await patchConsultation({ status: 'CONSENT_GRANTED' })
      }
      if (step.key === 'history' && consultationId) {
        const historyText = generateNoteText({ region, verified, doctorName, patientName: patientForm.full_name })
        await patchConsultation({ history_text: historyText })
      }
      if (step.key === 'recording' && consultationId) {
        if (recorder.transcript) {
          try {
            await patchConsultation({ transcript_text: recorder.transcript, status: 'AI_REVIEW' })
          } catch {
            await patchConsultation({ transcript_text: recorder.transcript })
          }
        }
      }
      if (step.key === 'clinical') {
        if (!diagnosisCode || !diagnosisName) {
          throw new Error('Select a working diagnosis before continuing')
        }
        const composed = generateNoteText({
          doctorName,
          patientName: patientForm.full_name,
          region,
          verified,
          examination,
          diagnosis: `${diagnosisName} (${diagnosisCode})`,
          medications,
        })
        setNote(composed)
        let visitRep = ''
        let profBrief = ''
        let prov = 'gemini'
        try {
          const summary = await api<{ visitReport: string; professionalBrief: string; provider: string }>('/api/summaries/professional', {
            method: 'POST',
            body: JSON.stringify({
              patientId,
              consultationId,
              transcript: recorder.transcript ? analysisTextFromStoredTranscript(recorder.transcript) : undefined,
              note: composed,
              diagnosis: `${diagnosisName} (${diagnosisCode})`,
              examination,
              medications,
              region,
              patientName: patientForm.full_name,
              verified,
            }),
          })
          visitRep = summary.visitReport
          profBrief = summary.professionalBrief
          prov = summary.provider
        } catch (sumErr) {
          console.warn('Professional summary API unavailable, using note fallback:', sumErr)
          visitRep = `## Clinical Visit Summary\n**Patient:** ${patientForm.full_name}\n**Diagnosis:** ${diagnosisName} (${diagnosisCode})\n\n${composed}`
          profBrief = `Working diagnosis: ${diagnosisName} (${diagnosisCode}). Medications: ${medications || 'None recorded'}.`
        }

        setVisitReport(visitRep)
        setProfessionalBrief(profBrief)
        setSummaryProvider(prov)
        await patchConsultation({
          diagnosis_code: diagnosisCode,
          diagnosis_name: diagnosisName,
          current_medications: medications || null,
          examination_text: examination || null,
          note_text: composed,
          ai_summary: visitRep,
          professional_brief: profBrief,
          summary_provider: prov,
          status: 'CLINICAL_ENTRY',
        })
      }
      setStepIndex((i) => Math.min(i + 1, STEPS.length - 1))
      if (step.key === 'recording') {
        extractHistory().catch(() => {})
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not continue')
    } finally {
      setSaving(false)
      inFlight.current = false
    }
  }

  async function extractHistory() {
    setExtracting(true)
    setError(null)
    try {
      const res = await fetch('/api/ai/extract-history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          region,
          transcript: recorder.transcript
            ? analysisTextFromStoredTranscript(recorder.transcript)
            : patientForm.chief_complaint,
          patientId,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'History extraction failed')
      setDetected(json.detected ?? [])
      setVerified(json.detected ?? [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'History extraction failed')
    } finally {
      setExtracting(false)
    }
  }

  async function finish() {
    const id = consultationIdRef.current ?? consultationId
    if (!id || inFlight.current) return
    inFlight.current = true
    setSaving(true)
    setError(null)
    try {
      try {
        await patchConsultation({
          note_text: note,
          clinical_notes: note,
          final_conclusion: diagnosisName || null,
          ai_summary: visitReport || null,
          professional_brief: professionalBrief || null,
          summary_provider: summaryProvider,
          status: 'CLINICAL_ENTRY',
        }, id)
      } catch (err) {
        const message = err instanceof Error ? err.message : ''
        if (!message.includes('Cannot move consultation')) throw err
      }
      await patchConsultation({
        note_text: note,
        clinical_notes: note,
        final_conclusion: diagnosisName || null,
        ai_summary: visitReport || null,
        professional_brief: professionalBrief || null,
        summary_provider: summaryProvider,
        status: 'COMPLETED',
      }, id)
      router.push(`/consultations/${id}`)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete consultation')
    } finally {
      setSaving(false)
      inFlight.current = false
    }
  }

  return (
    <div className="flex min-h-full flex-col">
      <div className="border-b border-line bg-white/80 px-4 py-4 lg:px-10 backdrop-blur">
        <div className="flex items-center justify-between max-w-5xl">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">Workflow</p>
            <h1 className="text-base font-semibold text-ink">New consultation</h1>
          </div>
          <div className="flex items-center gap-1">
            {STEPS.map((s, i) => (
              <div key={s.key} className="flex items-center">
                <div className={cn(
                  'flex h-7 w-7 items-center justify-center rounded-full text-xs font-medium',
                  i < stepIndex
                    ? 'bg-brand-800 text-white'
                    : i === stepIndex
                    ? 'bg-brand-800 text-white ring-2 ring-brand-200 ring-offset-1'
                    : 'bg-canvas text-muted',
                )}>
                  {i + 1}
                </div>
                {i < STEPS.length - 1 && (
                  <div className={cn('mx-1 h-px w-6', i < stepIndex ? 'bg-brand-800' : 'bg-line')} />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="page max-w-5xl space-y-5">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-red-800">Unable to continue</p>
                <p className="mt-0.5 text-xs text-red-700">{error}</p>
              </div>
              <button
                type="button"
                onClick={() => setError(null)}
                className="text-xs text-red-600 hover:text-red-800 font-medium ml-4 shrink-0"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {step.key === 'patient' && (
          <div className="card space-y-4 p-5">
            <div>
              <label className="label">Patient name *</label>
              <input className="input" value={patientForm.full_name} onChange={(e) => setPatientForm({ ...patientForm, full_name: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Age</label>
                <input className="input" type="number" value={patientForm.age} onChange={(e) => setPatientForm({ ...patientForm, age: e.target.value })} />
              </div>
              <div>
                <label className="label">Gender</label>
                <select className="input" value={patientForm.gender} onChange={(e) => setPatientForm({ ...patientForm, gender: e.target.value as typeof patientForm.gender })}>
                  <option value="">Select</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>
            <div>
              <label className="label">Phone</label>
              <input className="input" value={patientForm.phone} onChange={(e) => setPatientForm({ ...patientForm, phone: e.target.value })} />
            </div>
            <div>
              <label className="label">Email</label>
              <input className="input" type="email" value={patientForm.email} onChange={(e) => setPatientForm({ ...patientForm, email: e.target.value })} />
            </div>
            <div>
              <p className="label mb-2">Anatomical region</p>
              <div className="flex gap-2">
                {(['ear', 'nose'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => { setRegion(r); setPresentingIds([]); setDetected([]); setVerified([]) }}
                    className={cn('btn-secondary text-xs capitalize', region === r && 'ring-2 ring-brand-700')}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="label mb-2">Presenting complaints *</p>
              <div className="space-y-2">
                {schema.chief_complaints.map((symptom) => {
                  const selected = presentingIds.includes(symptom.id)
                  return (
                    <label key={symptom.id} className="flex items-start gap-2 text-sm text-ink">
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={selected}
                        onChange={() => {
                          setPresentingIds((prev) =>
                            selected ? prev.filter((id) => id !== symptom.id) : [...prev, symptom.id],
                          )
                        }}
                      />
                      {symptom.label}
                    </label>
                  )
                })}
              </div>
            </div>
            {intakeMedia.length > 0 && (
              <div>
                <p className="label mb-2">Photos from patient intake</p>
                <PatientPhotos items={intakeMedia} />
              </div>
            )}
          </div>
        )}

        {step.key === 'consent' && (
          <div className="card space-y-4 p-5">
            <PrivacyNotice compact contactName={doctorName} />
            <label className="flex items-start gap-2 text-sm text-ink">
              <input type="checkbox" className="mt-1" checked={dataConsent} onChange={(e) => setDataConsent(e.target.checked)} />
              Patient data collection for this visit
            </label>
            <label className="flex items-start gap-2 text-sm text-ink">
              <input type="checkbox" className="mt-1" checked={recordingConsent} onChange={(e) => setRecordingConsent(e.target.checked)} />
              Consultation recording for transcription
            </label>
            <label className="flex items-start gap-2 text-sm text-ink">
              <input type="checkbox" className="mt-1" checked={aiConsent} onChange={(e) => setAiConsent(e.target.checked)} />
              AI processing of the transcript as a draft for doctor review
            </label>
          </div>
        )}

        {step.key === 'history' && schema && (
          <div className="space-y-4">
            <div className="flex gap-2">
              {(['ear', 'nose'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => { setRegion(r); setDetected([]); setVerified([]); setPresentingIds([]) }}
                  className={cn('btn-secondary text-xs capitalize', region === r && 'ring-2 ring-brand-700')}
                >
                  {r}
                </button>
              ))}
              <button
                type="button"
                className="btn-primary text-xs"
                onClick={extractHistory}
                disabled={extracting || (!recorder.transcript && !patientForm.chief_complaint)}
              >
                {extracting ? 'Extracting symptoms…' : 'Extract symptoms & history'}
              </button>
            </div>
            {!recorder.transcript && !patientForm.chief_complaint && (
              <p className="text-xs text-muted">History extraction is available once audio transcript or chief complaint is provided.</p>
            )}
            <HistoryReview
              key={`${region}:${detected.map((d) => d.symptom_id).join(',')}`}
              schema={schema}
              detected={detected}
              onConfirm={setVerified}
              onChange={setVerified}
              hideConfirmButton
            />
          </div>
        )}

        {step.key === 'recording' && (
          <div className="card space-y-4 p-5">
            <p className="text-sm text-muted">Record the encounter. Audio is transcribed over HTTP and is not kept as a permanent file.</p>
            <p className="text-xs text-muted">Current state: {status}</p>
            <div className="flex items-center gap-3">
              {!recorder.isRecording ? (
                <button type="button" className="btn-primary text-sm" onClick={() => recorder.start()} disabled={recorder.isTranscribing || !consultationId}>
                  {recorder.isTranscribing ? 'Transcribing…' : 'Start recording'}
                </button>
              ) : (
                <button type="button" className="btn-danger text-sm" onClick={() => recorder.stop()}>
                  Stop ({recorder.formatElapsed(recorder.elapsed)})
                </button>
              )}
              {recorder.isTranscribing && <span className="text-xs text-muted">Transcribing consultation…</span>}
            </div>
            {recorder.transcript && <TranscriptView transcript={recorder.transcript} />}
          </div>
        )}

        {step.key === 'clinical' && (
          <div className="space-y-4">
            <div className="card space-y-3 p-5">
              <div>
                <p className="label">Working diagnosis *</p>
                <p className="mb-3 text-xs text-muted">
                  Select the diagnosis that best fits this ENT case. Options are ordered by the complaints already recorded. ICD-10 is filled when you choose one; you can still search the full list.
                </p>
              </div>
              <div className="space-y-2">
                {differentialsFor(region, presentingIds).map((dx) => {
                  const selected = diagnosisCode === dx.icd10
                  return (
                    <label
                      key={dx.id}
                      className={cn(
                        'flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-3',
                        selected ? 'border-brand-700 bg-brand-50' : 'border-line bg-white hover:bg-surface-raised',
                      )}
                    >
                      <input
                        type="radio"
                        className="mt-1"
                        name="working-diagnosis"
                        checked={selected}
                        onChange={() => {
                          setDiagnosisCode(dx.icd10)
                          setDiagnosisName(dx.label)
                        }}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-ink">{dx.label}</p>
                        <p className="mt-0.5 text-xs text-muted">{dx.explanation}</p>
                        <p className="mt-1 font-mono text-[11px] text-brand-800">{dx.icd10} · {dx.icd10Name}</p>
                      </div>
                    </label>
                  )
                })}
              </div>
              <div className="pt-2">
                <label className="label">ICD-10 search (optional override)</label>
                <DiagnosisSearch value={diagnosisCode} name={diagnosisName} onChange={(code, name) => { setDiagnosisCode(code); setDiagnosisName(name) }} />
              </div>
            </div>
            <div className="card space-y-4 p-5">
              <label className="label">Examination</label>
              <textarea className="input min-h-[88px]" value={examination} onChange={(e) => setExamination(e.target.value)} />
            </div>
            <div className="card space-y-4 p-5">
              <label className="label">Medications</label>
              <MedicationAutocomplete
                onSelect={(med: MedicationResult) => {
                  const line = [med.brand_name, med.generic_name, med.default_dosage].filter(Boolean).join(' — ')
                  setMedications((prev) => prev ? `${prev}\n${line}` : line)
                }}
              />
              <textarea className="input min-h-[72px]" value={medications} onChange={(e) => setMedications(e.target.value)} />
            </div>
          </div>
        )}

        {step.key === 'note' && (
          <div className="space-y-4">
            <VisitSummaryCard visitReport={visitReport} professionalBrief={professionalBrief} provider={summaryProvider} />
            <div className="card space-y-4 p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-muted">Clinical note — doctor confirmation required</p>
              <textarea className="input min-h-[280px] note-display" value={note} onChange={(e) => setNote(e.target.value)} />
              {patientForm.email && (
                <a
                  href={`mailto:${patientForm.email}?subject=Your Consultation Note - ENT Scribe&body=${encodeURIComponent(note)}`}
                  className="btn-secondary text-xs"
                >
                  Email to patient
                </a>
              )}
            </div>
          </div>
        )}

        <div className="flex justify-between pb-8">
          <button
            type="button"
            className="btn-secondary text-sm"
            disabled={stepIndex === 0 || saving}
            onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
          >
            Back
          </button>
          {step.key !== 'note' ? (
            <button type="button" className="btn-primary text-sm" onClick={goNext} disabled={saving}>
              {saving ? 'Saving…' : 'Continue'}
            </button>
          ) : (
            <button type="button" className="btn-primary text-sm" onClick={finish} disabled={saving}>
              {saving ? 'Saving…' : 'Confirm and complete'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
