'use client'

import React, { useState, useEffect, useRef, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useAudioRecorder } from '@/features/voice/hooks/useAudioRecorder'
import TranscriptView from '@/components/clinical/TranscriptView'
import { analysisTextFromStoredTranscript } from '@/lib/transcript/document'
import DiagnosisSearch from '@/features/investigations/components/DiagnosisSearch'
import MedicationAutocomplete, { type MedicationResult } from '@/features/medications/components/MedicationAutocomplete'
import { ENT_DIFFERENTIALS } from '@/features/investigations/data/ent-differentials'
import { StatusIndicator } from '@/components/ui/StatusIndicator'
import ClinicalMediaPanel from '@/features/documents/components/ClinicalMediaPanel'
import type { ConsultationState } from '@/types/database'

export interface PatientData {
  id: string
  full_name?: string | null
  patient_number?: number | null
  age?: number | null
  gender?: string | null
  phone?: string | null
  email?: string | null
  dob?: string | null
  address?: string | null
  emergency_contact?: string | null
  chief_complaint?: string | null
  prior_treatment?: string | null
  current_medications?: string | null
  allergies?: string | null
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
  current_medications?: string | null
  clinical_notes?: string | null
  final_conclusion?: string | null
  note_text?: string | null
  transcript_text?: string | null
  ai_summary?: string | null
  professional_brief?: string | null
  summary_provider?: string | null
  consultation_date: string
}

export interface MediaData {
  id: string
  file_name: string | null
  mime_type: string | null
  storage_path?: string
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

interface PrescribedMed {
  id: string
  name: string
  genericName?: string
  dosage: string
  frequency: string
  duration: string
  instructions: string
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
  const [, startTransition] = useTransition()

  // State
  const [consultation, setConsultation] = useState<ConsultationData>(initialConsultation)
  const [status, setStatus] = useState<ConsultationState>(initialConsultation.status)
  const [isSaving, setIsSaving] = useState(false)
  const [saveSuccess, setSaveSuccess] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'workspace' | 'report'>('workspace')

  // Clinical inputs
  const [diagnosisCode, setDiagnosisCode] = useState(consultation.diagnosis_code || '')
  const [diagnosisName, setDiagnosisName] = useState(consultation.diagnosis_name || '')
  const [examinationText, setExaminationText] = useState(consultation.examination_text || '')
  const [clinicalNotes, setClinicalNotes] = useState(consultation.clinical_notes || consultation.note_text || '')
  const [aiSummary, setAiSummary] = useState(consultation.ai_summary || '')
  const [isAiLoading, setIsAiLoading] = useState(false)
  const [transcriptEdit, setTranscriptEdit] = useState(consultation.transcript_text || '')
  const [isEditingTranscript, setIsEditingTranscript] = useState(false)

  // Medications
  const [prescribedMeds, setPrescribedMeds] = useState<PrescribedMed[]>(() => {
    if (!consultation.current_medications) return []
    try {
      const parsed = JSON.parse(consultation.current_medications)
      if (Array.isArray(parsed)) return parsed
    } catch {}
    // If string format
    return consultation.current_medications.split('\n').filter(Boolean).map((line, idx) => ({
      id: `init-${idx}`,
      name: line,
      dosage: '',
      frequency: 'Once daily',
      duration: '5 days',
      instructions: 'After food',
    }))
  })

  // Safety alerts
  const [safetyAlerts, setSafetyAlerts] = useState<Array<{ type: 'danger' | 'warning' | 'info'; message: string; title: string }>>([])
  const [isCheckingSafety, setIsCheckingSafety] = useState(false)

  // Audio Recorder Hook
  const recorder = useAudioRecorder({
    patientId: patient.id,
    consultationId: consultation.id,
    onError: (msg) => setErrorMessage(`Voice Recording: ${msg}`),
    onTranscribed: (text) => {
      setTranscriptEdit(text)
      setConsultation((prev) => ({ ...prev, transcript_text: text }))
    },
  })

  // Synchronize transcript if recorder finished
  useEffect(() => {
    if (recorder.transcript && recorder.transcript !== transcriptEdit) {
      setTranscriptEdit(recorder.transcript)
    }
  }, [recorder.transcript, transcriptEdit])

  // Run automated safety checks whenever prescribed meds change
  useEffect(() => {
    if (prescribedMeds.length === 0) {
      setSafetyAlerts([])
      return
    }

    let isMounted = true
    async function checkSafety() {
      setIsCheckingSafety(true)
      const alerts: Array<{ type: 'danger' | 'warning' | 'info'; message: string; title: string }> = []

      try {
        const medNames = prescribedMeds.map((m) => m.name)

        // 1. Drug-Drug Interactions
        const interRes = await fetch('/api/safety/drug-interactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            medications: medNames,
            allergies: patient.allergies ? [patient.allergies] : [],
          }),
        })

        if (interRes.ok) {
          const interData = await interRes.json()
          if (interData.warnings?.length) {
            interData.warnings.forEach((w: string) => {
              alerts.push({
                type: 'danger',
                title: 'Drug Safety Warning',
                message: w,
              })
            })
          }
          if (interData.interactions?.length) {
            interData.interactions.forEach((item: { pair: string[]; severity: string; description: string }) => {
              alerts.push({
                type: item.severity === 'severe' ? 'danger' : 'warning',
                title: `Interaction: ${item.pair.join(' + ')}`,
                message: item.description,
              })
            })
          }
        }

        // 2. Comorbidity Checks
        const patientConditions: string[] = []
        if (patient.chief_complaint) patientConditions.push(patient.chief_complaint)
        if (patient.prior_treatment) patientConditions.push(patient.prior_treatment)

        const comorbRes = await fetch('/api/safety/comorbidity-check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            conditions: patientConditions,
            medications: medNames,
            allergies: patient.allergies ? [patient.allergies] : [],
          }),
        })

        if (comorbRes.ok) {
          const comorbData = await comorbRes.json()
          if (comorbData.alerts?.length) {
            comorbData.alerts.forEach((alert: { condition: string; medication: string; severity: string; warning: string }) => {
              alerts.push({
                type: alert.severity === 'severe' ? 'danger' : 'warning',
                title: `Comorbidity Alert: ${alert.medication} with ${alert.condition}`,
                message: alert.warning,
              })
            })
          }
        }
      } catch {
        // Non-blocking safety check
      } finally {
        if (isMounted) {
          setSafetyAlerts(alerts)
          setIsCheckingSafety(false)
        }
      }
    }

    const timer = setTimeout(checkSafety, 400)
    return () => {
      isMounted = false
      clearTimeout(timer)
    }
  }, [prescribedMeds, patient.allergies, patient.chief_complaint, patient.prior_treatment])

  // Save consultation updates
  async function saveConsultation(newStatus?: ConsultationState) {
    setIsSaving(true)
    setErrorMessage(null)
    setSaveSuccess(false)

    try {
      const payload: Record<string, unknown> = {
        diagnosis_code: diagnosisCode || null,
        diagnosis_name: diagnosisName || null,
        examination_text: examinationText || null,
        clinical_notes: clinicalNotes || null,
        note_text: clinicalNotes || null,
        ai_summary: aiSummary || null,
        current_medications: JSON.stringify(prescribedMeds),
        transcript_text: transcriptEdit || null,
      }

      if (newStatus) {
        payload.status = newStatus
      }

      const res = await fetch(`/api/consultations/${consultation.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update consultation')
      }

      setConsultation(data.consultation)
      if (data.consultation?.status) {
        setStatus(data.consultation.status)
      }
      setSaveSuccess(true)
      setTimeout(() => setSaveSuccess(false), 3000)
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not save consultation')
    } finally {
      setIsSaving(false)
    }
  }

  // Finalize consultation
  async function finalizeConsultation() {
    if (!diagnosisName) {
      setErrorMessage('Please specify a Working/Confirmed Diagnosis before final sign-off.')
      return
    }

    if (!clinicalNotes.trim()) {
      setErrorMessage('Please include Doctor Clinical Notes before final sign-off.')
      return
    }

    if (!confirm('Are you sure you want to finalize and sign off this consultation? Once completed, raw audio transcripts will be cleared per clinical privacy compliance.')) {
      return
    }

    await saveConsultation('COMPLETED')
  }

  // Trigger Grounded AI Clinical Analysis
  async function triggerAiAnalysis() {
    const stored = transcriptEdit || recorder.transcript || ''
    const textToAnalyze = stored ? analysisTextFromStoredTranscript(stored) : consultation.chief_complaint || ''
    if (!textToAnalyze.trim()) {
      setErrorMessage('Please record audio or provide a transcript before running AI analysis.')
      return
    }

    setIsAiLoading(true)
    setErrorMessage(null)

    try {
      const res = await fetch('/api/ai/analyze-consultation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId: patient.id,
          consultationId: consultation.id,
          transcript: textToAnalyze,
          verifiedSymptoms: patient.chief_complaint ? [{ symptom_id: 'complaint', label: patient.chief_complaint }] : [],
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'AI Clinical Analysis unavailable')
      }

      setAiSummary(data.analysis)
      // Save AI summary to consultation state
      await fetch(`/api/consultations/${consultation.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ai_summary: data.analysis, status: 'AI_REVIEW' }),
      }).catch(() => {})
      setStatus('AI_REVIEW')
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'AI Analysis failed')
    } finally {
      setIsAiLoading(false)
    }
  }

  // Add medication
  function addMedication(med: MedicationResult) {
    const newEntry: PrescribedMed = {
      id: `${med.id}-${Date.now()}`,
      name: med.brand_name,
      genericName: med.generic_name || undefined,
      dosage: med.default_dosage || '500 mg',
      frequency: med.default_frequency || 'Once daily',
      duration: med.default_duration || '5 days',
      instructions: 'After meals',
    }
    setPrescribedMeds((prev) => [...prev, newEntry])
  }

  // Remove medication
  function removeMedication(id: string) {
    setPrescribedMeds((prev) => prev.filter((m) => m.id !== id))
  }

  // Insert AI draft into doctor notes
  function appendAiToNotes() {
    if (!aiSummary) return
    const appended = clinicalNotes
      ? `${clinicalNotes}\n\n--- AI EXTRACTED DRAFT (REVIEWED & ACCEPTED BY DOCTOR) ---\n${aiSummary}`
      : `--- AI EXTRACTED DRAFT (REVIEWED & ACCEPTED BY DOCTOR) ---\n${aiSummary}`
    setClinicalNotes(appended)
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 lg:p-8">
      {/* Top Navigation & Status Bar */}
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-5">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M19 12H5M12 19l-7-7 7-7" />
                </svg>
                Dashboard
              </Link>
              <span className="text-slate-600">/</span>
              <span className="text-xs text-slate-400">Consultation Workspace</span>
              <span className="text-slate-600">/</span>
              <span className="font-mono text-xs font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                Token: {queueToken}
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-3">
              <span>{patient.full_name || 'Patient Consultation'}</span>
              <StatusIndicator status={status} />
            </h1>
            <p className="text-xs text-slate-400">
              Dr. {doctorName} · {clinicName} · {new Date(consultation.consultation_date).toLocaleDateString('en-IN', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => setActiveTab(activeTab === 'workspace' ? 'report' : 'workspace')}
              className={`px-3.5 py-2 text-xs font-medium rounded-xl border transition flex items-center gap-1.5 ${
                activeTab === 'report'
                  ? 'bg-blue-600 text-white border-blue-500'
                  : 'bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800'
              }`}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="16" y1="13" x2="8" y2="13" />
                <line x1="16" y1="17" x2="8" y2="17" />
                <polyline points="10 9 9 9 8 9" />
              </svg>
              {activeTab === 'report' ? 'Return to Workspace' : 'Preview Clinical Report'}
            </button>

            <button
              onClick={() => saveConsultation()}
              disabled={isSaving}
              className="px-4 py-2 text-xs font-medium rounded-xl bg-slate-800 text-slate-200 hover:bg-slate-700 border border-slate-700 transition flex items-center gap-1.5 disabled:opacity-50"
            >
              {isSaving ? 'Saving…' : saveSuccess ? '✓ Saved' : 'Save Draft'}
            </button>

            {status !== 'COMPLETED' ? (
              <button
                onClick={finalizeConsultation}
                disabled={isSaving}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-emerald-600 text-white hover:bg-emerald-500 shadow-md shadow-emerald-950/40 transition flex items-center gap-1.5 disabled:opacity-50"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                Finalize & Sign Off
              </button>
            ) : (
              <span className="px-3.5 py-1.5 text-xs font-bold rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1.5">
                ✓ Signed & Completed
              </span>
            )}
          </div>
        </div>

        {/* Global Error Banner */}
        {errorMessage && (
          <div className="p-3.5 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-300 text-xs flex items-center justify-between">
            <span>{errorMessage}</span>
            <button onClick={() => setErrorMessage(null)} className="text-rose-400 hover:text-rose-200">✕</button>
          </div>
        )}

        {/* Tab 2: Official Printable Clinical Report */}
        {activeTab === 'report' ? (
          <div className="bg-white text-slate-900 rounded-2xl p-8 lg:p-12 shadow-2xl max-w-4xl mx-auto space-y-8 print:p-0 print:shadow-none print:m-0">
            {/* Header */}
            <div className="flex justify-between items-start border-b-2 border-slate-900 pb-6">
              <div>
                <h2 className="text-2xl font-black uppercase tracking-wide text-slate-900">{clinicName}</h2>
                <p className="text-xs text-slate-600 font-medium">Department of Otolaryngology (ENT) & Head-Neck Surgery</p>
                <p className="text-xs text-slate-500 mt-1">Consulting Physician: Dr. {doctorName}</p>
              </div>
              <div className="text-right">
                <div className="text-xs font-mono uppercase bg-slate-100 px-3 py-1.5 rounded-md font-bold text-slate-800 border border-slate-200">
                  Token: {queueToken}
                </div>
                <p className="text-xs text-slate-500 mt-2">
                  Date: {new Date(consultation.consultation_date).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </p>
              </div>
            </div>

            {/* Patient Demographics */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              <div>
                <span className="text-slate-500 block uppercase text-[10px] font-bold">Patient Name</span>
                <span className="font-bold text-slate-900 text-sm">{patient.full_name || 'N/A'}</span>
              </div>
              <div>
                <span className="text-slate-500 block uppercase text-[10px] font-bold">Age / Gender</span>
                <span className="font-semibold text-slate-800">
                  {[patient.age ? `${patient.age} Yrs` : null, patient.gender].filter(Boolean).join(' / ') || 'N/A'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block uppercase text-[10px] font-bold">Phone Number</span>
                <span className="font-mono text-slate-800">{patient.phone || 'N/A'}</span>
              </div>
              <div>
                <span className="text-slate-500 block uppercase text-[10px] font-bold">Known Allergies</span>
                <span className={patient.allergies ? 'font-bold text-rose-600' : 'text-slate-600'}>
                  {patient.allergies || 'No known allergies reported'}
                </span>
              </div>
            </div>

            {/* Chief Complaint */}
            <div className="space-y-1.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Chief Complaint & History</h3>
              <p className="text-sm text-slate-800 leading-relaxed bg-slate-50/50 p-3 rounded-lg border border-slate-100">
                {patient.chief_complaint || consultation.chief_complaint || 'No complaint specified'}
              </p>
            </div>

            {/* Working / Confirmed Diagnosis */}
            <div className="space-y-1.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Confirmed Clinical Diagnosis</h3>
              <div className="p-3 bg-blue-50/60 border border-blue-200 rounded-lg">
                <span className="font-bold text-blue-950 text-base">{diagnosisName || 'Under Investigation / Deferred'}</span>
                {diagnosisCode && (
                  <span className="ml-2 font-mono text-xs px-2 py-0.5 rounded bg-blue-600 text-white font-bold">
                    ICD-10: {diagnosisCode}
                  </span>
                )}
              </div>
            </div>

            {/* Prescribed Medications */}
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Rx / Prescribed Medications</h3>
              {prescribedMeds.length === 0 ? (
                <p className="text-xs italic text-slate-400">No medications prescribed for this visit.</p>
              ) : (
                <table className="w-full text-xs text-left border border-slate-200 rounded-lg overflow-hidden">
                  <thead className="bg-slate-100 text-slate-700 uppercase font-bold border-b border-slate-200">
                    <tr>
                      <th className="p-2.5">Medication</th>
                      <th className="p-2.5">Dosage</th>
                      <th className="p-2.5">Frequency</th>
                      <th className="p-2.5">Duration</th>
                      <th className="p-2.5">Instructions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {prescribedMeds.map((med, i) => (
                      <tr key={i} className="hover:bg-slate-50">
                        <td className="p-2.5 font-bold text-slate-900">
                          {med.name}
                          {med.genericName && <span className="block font-normal text-[10px] text-slate-500">{med.genericName}</span>}
                        </td>
                        <td className="p-2.5 text-slate-700">{med.dosage || '—'}</td>
                        <td className="p-2.5 text-slate-700">{med.frequency || '—'}</td>
                        <td className="p-2.5 text-slate-700">{med.duration || '—'}</td>
                        <td className="p-2.5 text-slate-700">{med.instructions || 'As advised'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Clinical Notes & Advice */}
            <div className="space-y-1.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Clinical Notes & Patient Instructions</h3>
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-800 min-h-[100px]">
                {clinicalNotes || 'No additional instructions provided.'}
              </div>
            </div>

            {/* Doctor Signature Block */}
            <div className="flex justify-between items-end pt-8 border-t border-slate-300">
              <div className="text-[11px] text-slate-400">
                <p>This report reflects the doctor-verified clinical encounter record.</p>
                <p>MediKiosk Clinical Documentation System · Authenticated Medical Record</p>
              </div>
              <div className="text-right">
                <div className="h-12 flex items-center justify-end">
                  <span className="font-serif italic text-lg text-blue-900">Dr. {doctorName}</span>
                </div>
                <div className="border-t border-slate-400 pt-1 w-48">
                  <p className="text-xs font-bold text-slate-900">Dr. {doctorName}</p>
                  <p className="text-[10px] text-slate-500">Consultant Otolaryngologist</p>
                </div>
              </div>
            </div>

            {/* Print action button */}
            <div className="pt-4 flex justify-end print:hidden">
              <button
                onClick={() => window.print()}
                className="px-6 py-2.5 bg-blue-600 text-white font-semibold text-xs rounded-xl shadow-lg hover:bg-blue-500 transition flex items-center gap-2"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="6 9 6 2 18 2 18 9" />
                  <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                  <rect width="12" height="8" x="6" y="14" />
                </svg>
                Print / Save PDF Report
              </button>
            </div>
          </div>
        ) : (
          /* Tab 1: Comprehensive 10-Section Doctor Workspace */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Column (5 Cols): Patient Intake, Media, History, Recording, AI Panel */}
            <div className="lg:col-span-5 space-y-6">
              {/* Section 1: Patient Demographics & Intake Information */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4 backdrop-blur">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                      <circle cx="12" cy="7" r="4" />
                    </svg>
                    1. Patient Intake & Demographics
                  </h2>
                  <Link
                    href={`/patients/${patient.id}`}
                    className="text-[11px] text-blue-400 hover:text-blue-300 font-medium"
                  >
                    View Chart →
                  </Link>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-slate-500 block text-[10px]">Full Name</span>
                    <span className="font-semibold text-slate-200">{patient.full_name || 'Anonymous'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">Age / Gender</span>
                    <span className="text-slate-300">
                      {[patient.age ? `${patient.age}Y` : null, patient.gender].filter(Boolean).join(' · ') || 'Not given'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">Phone</span>
                    <span className="font-mono text-slate-300">{patient.phone || 'Not given'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">Emergency Contact</span>
                    <span className="text-slate-300">{patient.emergency_contact || 'None'}</span>
                  </div>
                </div>

                {/* Raw Chief Complaint */}
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 block">
                    Chief Complaint (Patient&apos;s Own Words)
                  </span>
                  <p className="text-xs text-amber-200 font-medium leading-relaxed">
                    &ldquo;{patient.chief_complaint || consultation.chief_complaint || 'No complaint stated'}&rdquo;
                  </p>
                </div>

                {/* Medical History Badges */}
                <div className="space-y-2 pt-1 border-t border-slate-800/80 text-xs">
                  <div>
                    <span className="text-[10px] font-medium text-slate-400 block">Prior Treatments:</span>
                    <span className="text-slate-300">{patient.prior_treatment || 'None specified'}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-medium text-slate-400 block">Current Medications:</span>
                    <span className="text-slate-300">{patient.current_medications || 'None specified'}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-medium text-slate-400 block">Known Allergies:</span>
                    {patient.allergies ? (
                      <span className="inline-block px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 font-semibold text-[11px]">
                        ⚠️ {patient.allergies}
                      </span>
                    ) : (
                      <span className="text-slate-400">None reported</span>
                    )}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-800 space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Clinical media
                  </span>
                  <ClinicalMediaPanel
                    patientId={patient.id}
                    consultationId={initialConsultation.id}
                    initialMedia={media}
                  />
                </div>
              </div>

              {/* Section 2: Recording Controls with Status Indicators */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4 backdrop-blur">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                      <line x1="12" y1="19" x2="12" y2="23" />
                      <line x1="8" y1="23" x2="16" y2="23" />
                    </svg>
                    2. Voice Recording (Sarvam STT)
                  </h2>
                  <div className="flex items-center gap-1.5 font-mono text-xs">
                    {recorder.isRecording && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-400 border border-rose-500/30 text-[11px] font-bold">
                        <span className="h-2 w-2 rounded-full bg-rose-500 animate-ping"></span>
                        {recorder.isPaused ? 'PAUSED' : 'RECORDING'} · {recorder.formatElapsed(recorder.elapsed)}
                      </span>
                    )}
                    {recorder.isTranscribing && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/30 text-[11px]">
                        Transcribing (Roman script + speaker labels when the provider returns them)…
                      </span>
                    )}
                    {recorder.transcriptionStatus === 'failed' && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30 text-[11px]">
                        Transcription failed
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!recorder.isRecording ? (
                    <button
                      onClick={recorder.start}
                      disabled={recorder.isTranscribing}
                      className="px-4 py-2 text-xs font-semibold rounded-xl bg-rose-600 text-white hover:bg-rose-500 shadow-md shadow-rose-950/40 transition flex items-center gap-2 disabled:opacity-50"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                        <circle cx="12" cy="12" r="10" />
                      </svg>
                      Start Recording
                    </button>
                  ) : (
                    <>
                      {recorder.isPaused ? (
                        <button
                          onClick={recorder.resume}
                          className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-amber-600 text-white hover:bg-amber-500 transition flex items-center gap-1.5"
                        >
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                            <polygon points="5 3 19 12 5 21 5 3" />
                          </svg>
                          Resume
                        </button>
                      ) : (
                        <button
                          onClick={recorder.pause}
                          className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-amber-700 text-white hover:bg-amber-600 transition flex items-center gap-1.5"
                        >
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                            <rect x="6" y="4" width="4" height="16" />
                            <rect x="14" y="4" width="4" height="16" />
                          </svg>
                          Pause
                        </button>
                      )}

                      <button
                        onClick={recorder.stop}
                        className="px-4 py-2 text-xs font-semibold rounded-xl bg-slate-800 text-white hover:bg-slate-700 border border-slate-700 transition flex items-center gap-2"
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                          <rect x="4" y="4" width="16" height="16" />
                        </svg>
                        Stop & Transcribe
                      </button>
                    </>
                  )}

                  {transcriptEdit && (
                    <button
                      onClick={triggerAiAnalysis}
                      disabled={isAiLoading}
                      className="px-4 py-2 text-xs font-semibold rounded-xl bg-blue-600 text-white hover:bg-blue-500 shadow-md shadow-blue-900/30 transition flex items-center gap-1.5 ml-auto disabled:opacity-50"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
                      </svg>
                      {isAiLoading ? 'Analyzing…' : 'Generate Clinical Draft'}
                    </button>
                  )}
                </div>

                {/* Section 3: Live / Final Diarized Transcript Viewer */}
                <div className="space-y-2 pt-2 border-t border-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Consultation transcript
                    </span>
                    <button
                      onClick={() => setIsEditingTranscript(!isEditingTranscript)}
                      className="text-[10px] text-blue-400 hover:text-blue-300 font-medium"
                    >
                      {isEditingTranscript ? 'Done editing' : 'Edit transcript'}
                    </button>
                  </div>

                  {transcriptEdit ? (
                    <div className="max-h-72 overflow-y-auto p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs">
                      <TranscriptView
                        transcript={transcriptEdit}
                        editable={isEditingTranscript}
                        onChange={setTranscriptEdit}
                      />
                    </div>
                  ) : recorder.isTranscribing ? (
                    <p className="text-xs text-slate-400 italic p-3 bg-slate-950/60 rounded-xl border border-slate-900">
                      Transcribing recording. Speaker labels appear only if the speech service returns them.
                    </p>
                  ) : (
                    <p className="text-xs text-slate-500 italic p-3 bg-slate-950/60 rounded-xl border border-slate-900">
                      No audio transcript available yet. Click &ldquo;Start Recording&rdquo; to capture consultation audio.
                    </p>
                  )}
                </div>
              </div>

              {/* Section 4: Grounded AI Clinical Analysis Panel */}
              {aiSummary && (
                <div className="rounded-2xl border border-blue-500/30 bg-blue-950/20 p-5 space-y-3 backdrop-blur">
                  {/* Mandatory Explicit Label */}
                  <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2">
                    <span className="text-amber-400 text-sm">⚠️</span>
                    <div className="text-[11px] text-amber-200 leading-tight">
                      <strong className="font-semibold block">AI-generated draft — requires doctor verification</strong>
                      <span>Review carefully before incorporating into official medical record.</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-blue-300">
                      Grounded Clinical Extraction
                    </h3>
                    <button
                      onClick={appendAiToNotes}
                      className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-blue-600/30 hover:bg-blue-600/50 text-blue-200 border border-blue-500/40 transition"
                    >
                      + Append to Notes
                    </button>
                  </div>

                  <div className="max-h-64 overflow-y-auto p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs font-sans whitespace-pre-wrap leading-relaxed text-slate-200">
                    {aiSummary}
                  </div>
                </div>
              )}
            </div>

            {/* Right Column (7 Cols): Diagnosis, Medications, Safety Checks, Notes Editor */}
            <div className="lg:col-span-7 space-y-6">
              {/* Section 5: Diagnosis Section (ICD-10) */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4 backdrop-blur">
                <div className="border-b border-slate-800 pb-3 flex items-center justify-between">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
                    </svg>
                    5. Clinical Diagnosis & ICD-10 Coding
                  </h2>
                  {diagnosisCode && (
                    <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded bg-blue-500/20 text-blue-300 border border-blue-500/30">
                      {diagnosisCode}
                    </span>
                  )}
                </div>

                {/* Confirmed / Working Diagnosis Input */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                    Confirmed / Working Diagnosis <span className="text-rose-400">*</span>
                  </label>
                  <DiagnosisSearch
                    value={diagnosisCode}
                    name={diagnosisName}
                    onChange={(code, name) => {
                      setDiagnosisCode(code)
                      setDiagnosisName(name)
                    }}
                    required
                  />
                </div>

                {/* Differential Diagnoses Suggestions */}
                <div className="space-y-2 pt-2 border-t border-slate-800/80">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Suggested Differentials (One-Click Select):
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {ENT_DIFFERENTIALS.slice(0, 8).map((diff) => (
                      <button
                        key={diff.id}
                        type="button"
                        onClick={() => {
                          setDiagnosisCode(diff.icd10)
                          setDiagnosisName(diff.label)
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs transition border ${
                          diagnosisCode === diff.icd10
                            ? 'bg-blue-600 text-white border-blue-500 font-semibold'
                            : 'bg-slate-800/80 text-slate-300 border-slate-700/60 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        {diff.label} <span className="font-mono text-[10px] text-slate-400">({diff.icd10})</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Section 6: Medications Section & Automated Safety Checks */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4 backdrop-blur">
                <div className="border-b border-slate-800 pb-3 flex items-center justify-between">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z" />
                      <path d="m8.5 8.5 7 7" />
                    </svg>
                    6. Medications & Automated Safety Engine
                  </h2>
                  {isCheckingSafety && (
                    <span className="text-[10px] text-slate-400 flex items-center gap-1 font-mono">
                      Checking safety…
                    </span>
                  )}
                </div>

                {/* Medication Autocomplete Search */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                    Add Medication from Formulary
                  </label>
                  <MedicationAutocomplete
                    onSelect={addMedication}
                    placeholder="Search medication (e.g. Augmentin, Ciprofloxacin, Paracetamol)…"
                  />
                </div>

                {/* Automated Safety Alerts */}
                {safetyAlerts.length > 0 && (
                  <div className="space-y-2">
                    {safetyAlerts.map((alert, idx) => (
                      <div
                        key={idx}
                        className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                          alert.type === 'danger'
                            ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                            : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                        }`}
                      >
                        <span className="text-base shrink-0">⚠️</span>
                        <div>
                          <strong className="font-bold block text-sm">{alert.title}</strong>
                          <span className="leading-relaxed">{alert.message}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Prescribed Medications Table */}
                <div className="space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Prescribed Therapy ({prescribedMeds.length})
                  </span>
                  {prescribedMeds.length === 0 ? (
                    <p className="text-xs text-slate-500 italic p-3 bg-slate-950/60 rounded-xl border border-slate-900">
                      No medications prescribed yet. Search above to add items.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {prescribedMeds.map((med) => (
                        <div
                          key={med.id}
                          className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs"
                        >
                          <div className="space-y-0.5 min-w-[140px]">
                            <span className="font-bold text-white block">{med.name}</span>
                            {med.genericName && (
                              <span className="text-[10px] text-slate-400 block">{med.genericName}</span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={med.dosage}
                              onChange={(e) => {
                                const val = e.target.value
                                setPrescribedMeds((prev) =>
                                  prev.map((m) => (m.id === med.id ? { ...m, dosage: val } : m))
                                )
                              }}
                              placeholder="Dosage (500mg)"
                              className="px-2 py-1 text-xs bg-slate-900 border border-slate-800 rounded-lg text-slate-200 w-24"
                            />
                            <input
                              type="text"
                              value={med.frequency}
                              onChange={(e) => {
                                const val = e.target.value
                                setPrescribedMeds((prev) =>
                                  prev.map((m) => (m.id === med.id ? { ...m, frequency: val } : m))
                                )
                              }}
                              placeholder="Frequency"
                              className="px-2 py-1 text-xs bg-slate-900 border border-slate-800 rounded-lg text-slate-200 w-24"
                            />
                            <input
                              type="text"
                              value={med.duration}
                              onChange={(e) => {
                                const val = e.target.value
                                setPrescribedMeds((prev) =>
                                  prev.map((m) => (m.id === med.id ? { ...m, duration: val } : m))
                                )
                              }}
                              placeholder="Duration"
                              className="px-2 py-1 text-xs bg-slate-900 border border-slate-800 rounded-lg text-slate-200 w-20"
                            />
                            <button
                              type="button"
                              onClick={() => removeMedication(med.id)}
                              className="text-rose-400 hover:text-rose-300 p-1 rounded hover:bg-rose-500/10"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Section 7: Doctor Clinical Notes Editor */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4 backdrop-blur">
                <div className="border-b border-slate-800 pb-3 flex items-center justify-between">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                    </svg>
                    7. Doctor Clinical Notes (Physician Authored)
                  </h2>
                  <span className="text-[11px] text-slate-400">Never overwritten by AI</span>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                      Physical Examination (ENT Observations)
                    </label>
                    <textarea
                      value={examinationText}
                      onChange={(e) => setExaminationText(e.target.value)}
                      rows={3}
                      className="w-full text-xs bg-slate-950 border border-slate-800 rounded-xl p-3 text-slate-200 focus:outline-none focus:border-blue-500"
                      placeholder="e.g. Otoscopy: Bilateral EAC clear, TM intact with good cone of light. Anterior Rhinoscopy: Mucosa pink..."
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                      Clinical Notes, Assessment & Plan <span className="text-rose-400">*</span>
                    </label>
                    <textarea
                      value={clinicalNotes}
                      onChange={(e) => setClinicalNotes(e.target.value)}
                      rows={6}
                      className="w-full text-xs font-sans bg-slate-950 border border-slate-800 rounded-xl p-3 text-slate-200 focus:outline-none focus:border-blue-500"
                      placeholder="Doctor's clinical findings, assessment, follow-up instructions, and patient counsel..."
                    />
                  </div>
                </div>
              </div>

              {/* Section 10: Previous Patient Encounter Timeline */}
              {pastConsultations.length > 0 && (
                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3 backdrop-blur">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Past Consultations for this Patient ({pastConsultations.length})
                  </h3>
                  <div className="divide-y divide-slate-800 text-xs">
                    {pastConsultations.map((past) => (
                      <div key={past.id} className="py-2.5 flex items-center justify-between">
                        <div>
                          <span className="font-medium text-slate-300">
                            {past.diagnosis_name || 'General ENT Consultation'}
                          </span>
                          <span className="text-[10px] text-slate-500 block">
                            {new Date(past.consultation_date).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </span>
                        </div>
                        <Link
                          href={`/consultations/${past.id}`}
                          className="text-xs text-blue-400 hover:text-blue-300"
                        >
                          View →
                        </Link>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
