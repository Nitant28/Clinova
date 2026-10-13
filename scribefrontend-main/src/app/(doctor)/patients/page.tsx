import Link from 'next/link'
import { createClient } from '@/lib/db/supabase/server'
import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { formatDate } from '@/lib/utils'

export const dynamic = 'force-dynamic'

export default async function PatientsPage({
  searchParams,
}: {
  searchParams: { q?: string }
}) {
  let ctx
  let errorMsg: string | null = null
  let patients: any[] = []
  const q = searchParams.q?.trim() ?? ''

  try {
    ctx = await getAuthorizedClinicContext()
    const supabase = await createClient()

    let query = supabase
      .from('patients')
      .select('id, full_name, age, gender, phone, patient_number, created_at, chief_complaint, date_of_birth')
      .eq('clinic_id', ctx.clinicId)
      .is('erased_at', null)
      .order('created_at', { ascending: false })

    if (q) query = query.ilike('full_name', `%${q}%`)

    const { data } = await query
    patients = data ?? []
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : 'Could not fetch patients'
  }

  return (
    <div className="p-6 lg:p-10 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Patients</h1>
          <p className="text-slate-400 text-sm mt-1">All patient records authorized for your active clinic.</p>
        </div>
        <div className="flex gap-3">
          <Link
            href="/consultations/new"
            className="px-4 py-2 text-sm font-medium rounded-xl border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 transition"
          >
            New Consultation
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
            placeholder="Search patients by full name…"
          />
        </div>
      </form>

      {/* Patient Table / Empty State */}
      {patients.length === 0 ? (
        <div className="text-center py-20 rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
          <div className="w-12 h-12 rounded-full bg-slate-800 flex items-center justify-center mx-auto text-slate-400 mb-3">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
            </svg>
          </div>
          <p className="text-base font-medium text-slate-200">{q ? 'No matching patients' : 'No patient records found'}</p>
          <p className="text-xs text-slate-400 mt-1">{q ? 'Try a different search query.' : 'Start a consultation to create patient records.'}</p>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 overflow-hidden backdrop-blur">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400 bg-slate-800/30">
                  <th className="py-3.5 px-6">Patient</th>
                  <th className="py-3.5 px-4">Demographics</th>
                  <th className="py-3.5 px-4">Contact</th>
                  <th className="py-3.5 px-4">Chief Complaint</th>
                  <th className="py-3.5 px-4">Registered</th>
                  <th className="py-3.5 px-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {patients.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-800/40 transition">
                    <td className="py-4 px-6">
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-full bg-blue-900/40 border border-blue-500/20 text-blue-300 font-semibold text-xs flex items-center justify-center">
                          {p.full_name?.substring(0, 2).toUpperCase() || 'PT'}
                        </div>
                        <div>
                          <Link href={`/patients/${p.id}`} className="font-medium text-white hover:text-blue-400 hover:underline">
                            {p.full_name}
                          </Link>
                          {p.patient_number && (
                            <p className="text-xs font-mono text-slate-400">#{p.patient_number}</p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-4 text-xs text-slate-300">
                      {[p.age && `${p.age} yrs`, p.gender && p.gender.toUpperCase()].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="py-4 px-4 text-xs text-slate-400">
                      {p.phone || 'No phone recorded'}
                    </td>
                    <td className="py-4 px-4 text-xs text-slate-300 max-w-[240px] truncate">
                      {p.chief_complaint || <span className="italic text-slate-500">None</span>}
                    </td>
                    <td className="py-4 px-4 text-xs text-slate-400">
                      {p.created_at ? formatDate(p.created_at) : '—'}
                    </td>
                    <td className="py-4 px-6 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Link
                          href={`/consultations/new?patient_id=${p.id}`}
                          className="text-xs px-2.5 py-1.5 rounded-lg bg-blue-600/20 text-blue-300 hover:bg-blue-600/30 transition"
                        >
                          + Consultation
                        </Link>
                        <Link
                          href={`/patients/${p.id}`}
                          className="text-xs font-medium text-blue-400 hover:text-blue-300 px-2 py-1"
                        >
                          Profile &rarr;
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
