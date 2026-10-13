'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/db/supabase/client'
import { logAudit } from '@/lib/security/audit'
import { withdrawConsent } from '@/features/consent/services/consent'

// Statutory clinical-record retention. Erasure (DPDP s.12) cannot override a
// retention obligation imposed by law (s.12(3)); medico-legal/clinical records
// are typically retained for years. Configurable here.
const RETENTION_YEARS = 3

type Props = { patientId: string; doctorId: string; latestConsultationDate: string | null }

export default function PatientDataRights({ patientId, doctorId, latestConsultationDate }: Props) {
  const supabase = createClient()
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  // DPDP s.11 — right to access: export all of the patient's data as JSON.
  async function exportData() {
    setBusy('export'); setMsg(null)
    try {
      const [{ data: patient }, { data: consultations }, { data: consents }] = await Promise.all([
        supabase.from('patients').select('*').eq('id', patientId).single(),
        supabase.from('consultations').select('*').eq('patient_id', patientId),
        supabase.from('consents').select('*').eq('patient_id', patientId),
      ])
      const bundle = { exported_at: new Date().toISOString(), patient, consultations, consents }
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url; a.download = `patient-${patientId}.json`; a.click()
      URL.revokeObjectURL(url)
      await supabase.from('data_requests').insert({
        patient_id: patientId, doctor_id: doctorId, type: 'access', status: 'fulfilled',
        handled_by: doctorId, handled_at: new Date().toISOString(),
      })
      await logAudit(supabase, doctorId, { action: 'export', resourceType: 'patient', resourceId: patientId, patientId })
      setMsg({ kind: 'ok', text: 'Patient data exported as JSON.' })
    } catch {
      setMsg({ kind: 'err', text: 'Export failed — please try again.' })
    }
    setBusy(null)
  }

  // DPDP Rule 3(c)(i) — withdraw consent as easily as it was given.
  async function withdraw() {
    setBusy('withdraw'); setMsg(null)
    const { error } = await withdrawConsent(supabase, patientId)
    if (error) {
      setMsg({ kind: 'err', text: 'Failed to withdraw consent.' })
    } else {
      await logAudit(supabase, doctorId, { action: 'update', resourceType: 'consent', patientId, metadata: { event: 'consent_withdrawn' } })
      setMsg({ kind: 'ok', text: 'Consent withdrawn — AI processing is now blocked for this patient.' })
    }
    setBusy(null)
  }

  // DPDP s.12 — right to erasure, subject to the retention guard above.
  async function erase() {
    setBusy('erase'); setMsg(null)
    if (latestConsultationDate) {
      const cutoff = new Date(); cutoff.setFullYear(cutoff.getFullYear() - RETENTION_YEARS)
      if (new Date(latestConsultationDate) > cutoff) {
        await supabase.from('data_requests').insert({
          patient_id: patientId, doctor_id: doctorId, type: 'erasure', status: 'rejected',
          handled_by: doctorId, handled_at: new Date().toISOString(),
          notes: `Within ${RETENTION_YEARS}-year clinical-record retention`,
        })
        setMsg({ kind: 'err', text: `Erasure refused — clinical records must be retained for ${RETENTION_YEARS} years (DPDP s.12(3)). Request logged.` })
        setBusy(null); return
      }
    }
    if (!confirm("Erase this patient's identifying data? This cannot be undone.")) { setBusy(null); return }
    const { error } = await supabase.from('patients').update({
      erased_at: new Date().toISOString(),
      erasure_reason: 'Data-principal erasure request (DPDP s.12)',
      full_name: '[ERASED]', phone: null, email: null, date_of_birth: null,
    }).eq('id', patientId)
    if (error) { setMsg({ kind: 'err', text: 'Erasure failed.' }); setBusy(null); return }
    await supabase.from('data_requests').insert({
      patient_id: patientId, doctor_id: doctorId, type: 'erasure', status: 'fulfilled',
      handled_by: doctorId, handled_at: new Date().toISOString(),
    })
    await logAudit(supabase, doctorId, { action: 'delete', resourceType: 'patient', resourceId: patientId, patientId })
    router.push('/patients'); router.refresh()
  }

  return (
    <div className="card p-4 lg:p-5">
      <h2 className="mb-1 text-sm font-semibold text-gray-900">Data &amp; privacy</h2>
      <p className="mb-3 text-xs text-gray-500">Patient rights under the DPDP Act, 2023.</p>
      <div className="flex flex-wrap gap-2">
        <button onClick={exportData} disabled={busy !== null} className="btn-secondary text-xs disabled:opacity-40">
          {busy === 'export' ? 'Exporting…' : 'Export data (access)'}
        </button>
        <button onClick={withdraw} disabled={busy !== null} className="btn-secondary text-xs disabled:opacity-40">
          {busy === 'withdraw' ? 'Withdrawing…' : 'Withdraw consent'}
        </button>
        <button onClick={erase} disabled={busy !== null} className="btn-danger text-xs disabled:opacity-40">
          {busy === 'erase' ? 'Processing…' : 'Erase data'}
        </button>
      </div>
      {msg && (
        <p className={`mt-3 rounded-lg px-3 py-2 text-xs ${msg.kind === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'}`}>
          {msg.text}
        </p>
      )}
    </div>
  )
}
