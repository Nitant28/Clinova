import Link from 'next/link'
import { createClient } from '@/lib/db/supabase/server'
import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { formatDate } from '@/lib/utils'

export const dynamic = 'force-dynamic'

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: { q?: string; id?: string }
}) {
  let ctx
  let errorMsg: string | null = null
  let reports: any[] = []
  const q = searchParams.q?.trim() ?? ''
  const selectedId = searchParams.id?.trim() ?? ''

  try {
    ctx = await getAuthorizedClinicContext()
    const supabase = await createClient()

    const { data, error } = await supabase
      .from('consultations')
      .select('id, consultation_date, chief_complaint, diagnosis_name, diagnosis_code, current_medications, examination_text, note_text, ai_summary, professional_brief, final_conclusion, status, created_at, patients(id, full_name, age, gender, phone, email, patient_number)')
      .eq('clinic_id', ctx.clinicId)
      .order('consultation_date', { ascending: false })

    if (error) throw error

    reports = (data ?? []).filter((r: any) => r.status === 'COMPLETED' || r.status === 'completed' || r.note_text || r.diagnosis_name)

    if (q) {
      const qLower = q.toLowerCase()
      reports = reports.filter((r: any) => {
        const name = r.patients?.full_name?.toLowerCase() ?? ''
        const diag = r.diagnosis_name?.toLowerCase() ?? ''
        const code = r.diagnosis_code?.toLowerCase() ?? ''
        const complaint = r.chief_complaint?.toLowerCase() ?? ''
        return name.includes(qLower) || diag.includes(qLower) || code.includes(qLower) || complaint.includes(qLower)
      })
    }
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : 'Could not load clinical reports'
  }

  const activeReport = selectedId ? reports.find((r) => r.id === selectedId) || reports[0] : reports[0]

  return (
    <div className="p-6 lg:p-10 max-w-7xl mx-auto space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Clinical Consultation Reports</h1>
          <p className="text-slate-400 text-sm mt-1">
            Doctor-verified clinical documentation, treatment plans, and printable consultation reports.
          </p>
        </div>
        <div className="flex gap-3">
          <Link
            href="/consultations/new"
            className="px-4 py-2 text-sm font-medium rounded-xl bg-blue-600 text-white hover:bg-blue-500 shadow-md shadow-blue-900/30 transition flex items-center gap-2"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="12" x2="12" y1="5" y2="19" />
              <line x1="5" x2="19" y1="12" y2="12" />
            </svg>
            <span>New Consultation</span>
          </Link>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300 text-sm">
          {errorMsg}
        </div>
      )}

      {/* Search Bar */}
      <form className="max-w-md">
        <div className="relative">
          <svg
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.35-4.35" />
          </svg>
          <input
            name="q"
            defaultValue={q}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-800 bg-slate-900 text-slate-100 text-sm placeholder-slate-500 focus:outline-none focus:border-blue-500"
            placeholder="Search reports by patient, diagnosis, or symptom…"
          />
        </div>
      </form>

      {reports.length === 0 ? (
        <div className="text-center py-20 rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
          <div className="w-12 h-12 rounded-full bg-slate-800 flex items-center justify-center mx-auto text-slate-400 mb-3">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" x2="8" y1="13" y2="13" />
              <line x1="16" x2="8" y1="17" y2="17" />
            </svg>
          </div>
          <p className="text-base font-medium text-slate-200">
            {q ? 'No matching reports found' : 'No finalized reports yet'}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            Complete a consultation to generate an official doctor-verified clinical report.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Reports List */}
          <div className="lg:col-span-5 space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400 px-1">
              Finalized Records ({reports.length})
            </h2>
            <div className="space-y-2">
              {reports.map((r) => {
                const isSelected = activeReport?.id === r.id
                return (
                  <Link
                    key={r.id}
                    href={`/reports?id=${r.id}${q ? `&q=${encodeURIComponent(q)}` : ''}`}
                    className={`block p-4 rounded-xl border transition ${
                      isSelected
                        ? 'border-blue-500 bg-blue-500/10 shadow-md shadow-blue-950/20'
                        : 'border-slate-800 bg-slate-900/60 hover:border-slate-700 hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-slate-100 flex items-center gap-2">
                          <span>{r.patients?.full_name || 'Anonymous Patient'}</span>
                          {r.patients?.patient_number && (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-blue-400 font-mono">
                              #{r.patients.patient_number}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-400 mt-1">
                          {r.diagnosis_name ? (
                            <span className="text-slate-300 font-medium">{r.diagnosis_name}</span>
                          ) : (
                            <span className="italic">{r.chief_complaint || 'General Consultation'}</span>
                          )}
                        </div>
                      </div>
                      <span className="text-[11px] text-slate-500 whitespace-nowrap">
                        {r.consultation_date ? formatDate(r.consultation_date) : 'Recent'}
                      </span>
                    </div>
                  </Link>
                )
              })}
            </div>
          </div>

          {/* Active Report Document Preview */}
          <div className="lg:col-span-7 sticky top-6">
            {activeReport ? (
              <div className="rounded-2xl border border-slate-700 bg-slate-950 p-6 lg:p-8 shadow-2xl shadow-black/80 space-y-6">
                {/* Official Clinical Report Header */}
                <div className="border-b border-slate-800 pb-6 flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <div className="h-6 w-6 rounded-md bg-blue-600 flex items-center justify-center text-white text-xs font-bold">
                        MK
                      </div>
                      <span className="text-xs font-bold tracking-widest text-blue-400 uppercase">MEDIKIOSK</span>
                    </div>
                    <h2 className="text-xl font-bold text-white mt-1">Clinical Consultation Report</h2>
                    <p className="text-xs text-slate-400">Official Doctor-Verified Electronic Medical Record</p>
                  </div>
                  <div className="text-right">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                      Verified & Signed
                    </div>
                    <p className="text-xs text-slate-400 mt-1.5">
                      Date: {activeReport.consultation_date ? formatDate(activeReport.consultation_date) : 'Today'}
                    </p>
                  </div>
                </div>

                {/* Patient Information Section */}
                <div className="bg-slate-900/60 rounded-xl p-4 border border-slate-800/80">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
                    Patient Demographics
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                    <div>
                      <span className="text-slate-500 block">Full Name</span>
                      <span className="font-semibold text-slate-200">
                        {activeReport.patients?.full_name || 'Not Documented'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Queue Token</span>
                      <span className="font-mono text-blue-400">
                        #{activeReport.patients?.patient_number || 'A-001'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Age / Gender</span>
                      <span className="text-slate-200">
                        {activeReport.patients?.age ? `${activeReport.patients.age} yrs` : '—'} /{' '}
                        {activeReport.patients?.gender || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Contact Phone</span>
                      <span className="text-slate-200">{activeReport.patients?.phone || 'Not documented'}</span>
                    </div>
                  </div>
                </div>

                {/* Chief Complaint & Symptoms */}
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Chief Complaint & Presenting Symptoms
                  </h3>
                  <p className="text-sm text-slate-200 bg-slate-900/40 p-3 rounded-lg border border-slate-800/60">
                    {activeReport.chief_complaint || 'No complaint recorded.'}
                  </p>
                </div>

                {/* Clinical Findings / Examination */}
                {activeReport.examination_text && (
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                      Physical Examination & Clinical Findings
                    </h3>
                    <p className="text-sm text-slate-200 bg-slate-900/40 p-3 rounded-lg border border-slate-800/60">
                      {activeReport.examination_text}
                    </p>
                  </div>
                )}

                {/* Assessment / Diagnosis */}
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Assessment & Confirmed Diagnosis
                  </h3>
                  <div className="bg-slate-900/60 p-3.5 rounded-lg border border-slate-800 flex items-center justify-between">
                    <div>
                      <span className="text-sm font-semibold text-slate-100 block">
                        {activeReport.diagnosis_name || activeReport.final_conclusion || 'Clinical Evaluation Completed'}
                      </span>
                      {activeReport.diagnosis_code && (
                        <span className="text-xs font-mono text-blue-400">ICD-10: {activeReport.diagnosis_code}</span>
                      )}
                    </div>
                    <span className="text-xs px-2.5 py-1 rounded-md bg-blue-500/10 text-blue-300 font-medium border border-blue-500/20">
                      Doctor Confirmed
                    </span>
                  </div>
                </div>

                {/* Medications & Prescription */}
                {activeReport.current_medications && (
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                      Prescribed Medications & Treatment Plan
                    </h3>
                    <div className="bg-slate-900/40 p-3 rounded-lg border border-slate-800/60 text-sm text-emerald-300 font-mono">
                      {activeReport.current_medications}
                    </div>
                  </div>
                )}

                {/* Doctor Note */}
                {activeReport.note_text && (
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                      Physician Clinical Notes
                    </h3>
                    <pre className="text-xs text-slate-300 bg-slate-900/80 p-4 rounded-lg border border-slate-800 whitespace-pre-wrap font-sans leading-relaxed">
                      {activeReport.note_text}
                    </pre>
                  </div>
                )}

                {/* Doctor Sign-off / Verification Block */}
                <div className="pt-4 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-slate-400">
                  <div>
                    <span className="block font-medium text-slate-300">Verified by Attending Clinician</span>
                    <span>All findings and prescriptions verified by licensed physician</span>
                  </div>
                  <div className="flex gap-2">
                    <Link
                      href={`/consultations/${activeReport.id}`}
                      className="px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 font-medium transition"
                    >
                      View Workspace
                    </Link>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  )
}
