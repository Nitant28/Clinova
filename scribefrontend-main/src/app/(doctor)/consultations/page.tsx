import React from 'react'
import Link from 'next/link'
import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'
import { StatusIndicator } from '@/components/ui/StatusIndicator'

export const dynamic = 'force-dynamic'

export default async function ConsultationsPage({
  searchParams,
}: {
  searchParams: { status?: string; q?: string }
}) {
  let ctx
  let consultations: any[] = []
  let errorMsg: string | null = null
  const selectedStatus = searchParams.status || ''

  try {
    ctx = await getAuthorizedClinicContext()
    const supabase = await createClient()

    let query = supabase
      .from('consultations')
      .select('id, patient_id, status, chief_complaint, diagnosis_name, diagnosis_code, consultation_date, patients(full_name)')
      .eq('clinic_id', ctx.clinicId)
      .order('consultation_date', { ascending: false })

    if (selectedStatus) {
      query = query.eq('status', selectedStatus)
    }

    const { data } = await query
    consultations = data ?? []
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : 'Could not fetch consultations'
  }

  const statusOptions = [
    { label: 'All Statuses', value: '' },
    { label: 'Doctor Review', value: 'DOCTOR_REVIEW' },
    { label: 'AI Review', value: 'AI_REVIEW' },
    { label: 'Processing', value: 'PROCESSING' },
    { label: 'Completed', value: 'COMPLETED' },
    { label: 'Consent Granted', value: 'CONSENT_GRANTED' },
  ]

  return (
    <div className="p-6 lg:p-10 max-w-7xl mx-auto space-y-6">
      {/* Header & Quick Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Consultations</h1>
          <p className="text-slate-400 text-sm mt-1">
            Clinical encounters, AI-assisted summaries, and final doctor notes.
          </p>
        </div>
        <Link
          href="/consultations/new"
          className="px-4 py-2 text-sm font-medium rounded-xl bg-blue-600 text-white hover:bg-blue-500 shadow-md shadow-blue-900/30 transition flex items-center gap-2 self-start sm:self-auto"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          New Consultation
        </Link>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300 text-sm">
          {errorMsg}
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2 pb-2">
        {statusOptions.map((opt) => {
          const isActive = selectedStatus === opt.value
          return (
            <Link
              key={opt.value}
              href={opt.value ? `/consultations?status=${opt.value}` : '/consultations'}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-medium transition ${
                isActive
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
              }`}
            >
              {opt.label}
            </Link>
          )
        })}
      </div>

      {/* Consultations Table / Empty State */}
      {consultations.length === 0 ? (
        <div className="text-center py-20 rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
          <div className="w-12 h-12 rounded-full bg-slate-800 flex items-center justify-center mx-auto text-slate-400 mb-3">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
            </svg>
          </div>
          <p className="text-base font-medium text-slate-200">No consultations found</p>
          <p className="text-xs text-slate-400 mt-1">
            {selectedStatus ? `No consultations matching state ${selectedStatus}.` : 'Start a new consultation to record voice audio and extract clinical notes.'}
          </p>
          <Link
            href="/consultations/new"
            className="inline-block mt-4 px-4 py-2 text-xs font-medium rounded-xl bg-blue-600 text-white hover:bg-blue-500"
          >
            Start New Consultation
          </Link>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 overflow-hidden backdrop-blur">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400 bg-slate-800/30">
                  <th className="py-3.5 px-6">Patient</th>
                  <th className="py-3.5 px-4">Diagnosis / Complaint</th>
                  <th className="py-3.5 px-4">Date & Time</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {consultations.map((c) => {
                  const patientName = c.patients?.full_name || 'Anonymous Patient'
                  return (
                    <tr key={c.id} className="hover:bg-slate-800/40 transition">
                      <td className="py-4 px-6 font-medium text-slate-200">
                        <Link href={`/patients/${c.patient_id}`} className="hover:underline hover:text-blue-400">
                          {patientName}
                        </Link>
                      </td>
                      <td className="py-4 px-4 text-slate-300">
                        {c.diagnosis_name ? (
                          <span>
                            {c.diagnosis_name}{' '}
                            {c.diagnosis_code && (
                              <span className="font-mono text-xs text-blue-400">({c.diagnosis_code})</span>
                            )}
                          </span>
                        ) : (
                          <span className="text-slate-400 italic">{c.chief_complaint || 'No complaint listed'}</span>
                        )}
                      </td>
                      <td className="py-4 px-4 text-xs text-slate-400">
                        {new Date(c.consultation_date).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-4 px-4">
                        <StatusIndicator status={c.status} />
                      </td>
                      <td className="py-4 px-6 text-right">
                        <Link
                          href={`/consultations/${c.id}`}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-400 hover:text-blue-300"
                        >
                          View Details
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <polyline points="9 18 15 12 9 6" />
                          </svg>
                        </Link>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
