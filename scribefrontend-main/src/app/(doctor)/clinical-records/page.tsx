import Link from 'next/link'
import { createClient } from '@/lib/db/supabase/server'
import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { formatDate, formatTime } from '@/lib/utils'

export const dynamic = 'force-dynamic'

export default async function ClinicalRecordsPage({
  searchParams,
}: {
  searchParams: { q?: string }
}) {
  let ctx
  let errorMsg: string | null = null
  let records: any[] = []
  const q = searchParams.q?.trim() ?? ''

  try {
    ctx = await getAuthorizedClinicContext()
    const supabase = await createClient()

    let query = supabase
      .from('consultations')
      .select('id, consultation_date, diagnosis_name, diagnosis_code, status, note_text, patients(full_name, age, gender, patient_number)')
      .eq('clinic_id', ctx.clinicId)
      .order('consultation_date', { ascending: false })

    const { data: dbRecords, error } = await query
    if (error) throw error

    records = (dbRecords ?? []).filter((r: { status?: string }) => r.status === 'COMPLETED' || r.status === 'completed')

    if (q) {
      const qLower = q.toLowerCase()
      records = records.filter((r: any) => {
        const name = r.patients?.full_name?.toLowerCase() ?? ''
        const diag = r.diagnosis_name?.toLowerCase() ?? ''
        const code = r.diagnosis_code?.toLowerCase() ?? ''
        return name.includes(qLower) || diag.includes(qLower) || code.includes(qLower)
      })
    }
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : 'Could not load clinical records'
  }

  return (
    <div className="p-6 lg:p-10 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Clinical Records Archive</h1>
          <p className="text-slate-400 text-sm mt-1">Verified medical notes, ICD-10 diagnoses, and permanent consultation records.</p>
        </div>
        <Link href="/consultations/new" className="px-4 py-2 text-sm font-medium rounded-xl bg-blue-600 text-white hover:bg-blue-500 shadow-md shadow-blue-900/30 transition flex items-center gap-2 self-start sm:self-auto">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <line x1="12" x2="12" y1="5" y2="19"/><line x1="5" x2="19" y1="12" y2="12"/>
          </svg>
          <span>New Consultation</span>
        </Link>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300 text-sm">
          {errorMsg}
        </div>
      )}

      {/* Filter / Search Bar */}
      <form className="flex gap-3 max-w-md">
        <input
          name="q"
          defaultValue={q}
          className="w-full px-4 py-2.5 rounded-xl border border-slate-800 bg-slate-900 text-slate-100 text-sm placeholder-slate-500 focus:outline-none focus:border-blue-500"
          placeholder="Search patient, diagnosis, or ICD-10 code…"
        />
        <button type="submit" className="px-4 py-2.5 rounded-xl border border-slate-700 bg-slate-800 text-slate-200 text-xs font-medium hover:bg-slate-700">
          Filter
        </button>
      </form>

      {records.length === 0 ? (
        <div className="text-center py-20 rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
          <p className="text-base font-medium text-slate-200">{q ? 'No clinical records match your search' : 'No clinical records archived yet'}</p>
          <p className="mt-1 text-xs text-slate-400">Complete a consultation note to archive it in permanent records.</p>
          <Link href="/consultations/new" className="inline-block mt-4 px-4 py-2 text-xs font-medium rounded-xl bg-blue-600 text-white hover:bg-blue-500">
            Start New Consultation
          </Link>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 overflow-hidden backdrop-blur">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400 bg-slate-800/30">
                <th className="px-6 py-3.5">Patient</th>
                <th className="px-6 py-3.5">Date & Time</th>
                <th className="px-6 py-3.5">Diagnosis / ICD-10</th>
                <th className="px-6 py-3.5">Clinical Summary</th>
                <th className="px-6 py-3.5">Status</th>
                <th className="px-6 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {records.map((c: any) => (
                <tr key={c.id} className="hover:bg-slate-800/40 transition">
                  <td className="px-6 py-3.5">
                    <div className="font-medium text-slate-200 flex items-center gap-2">
                      <span>{c.patients?.full_name ?? '—'}</span>
                      {c.patients?.patient_number && (
                        <span className="text-xs bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-1.5 py-0.5 rounded font-mono font-bold">
                          #{c.patients.patient_number}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {[c.patients?.age && `${c.patients.age}Y`, c.patients?.gender].filter(Boolean).join(' · ')}
                    </div>
                  </td>
                  <td className="px-6 py-3.5 text-slate-400 text-xs">
                    <div>{formatDate(c.consultation_date)}</div>
                    <div className="text-[11px] text-slate-500">{formatTime(c.consultation_date)}</div>
                  </td>
                  <td className="px-6 py-3.5">
                    {c.diagnosis_name ? (
                      <>
                        <div className="text-slate-200 font-medium">{c.diagnosis_name}</div>
                        <div className="text-xs text-blue-400 font-mono">{c.diagnosis_code}</div>
                      </>
                    ) : (
                      <span className="text-slate-500 italic">Draft / Pending</span>
                    )}
                  </td>
                  <td className="px-6 py-3.5 max-w-xs">
                    <p className="text-xs text-slate-400 truncate">{c.note_text || 'No note details recorded.'}</p>
                  </td>
                  <td className="px-6 py-3.5">
                    <span className="px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      Completed
                    </span>
                  </td>
                  <td className="px-6 py-3.5 text-right">
                    <Link href={`/consultations/${c.id}`} className="text-xs font-medium text-blue-400 hover:text-blue-300">
                      View Record &rarr;
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
