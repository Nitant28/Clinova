import Link from 'next/link'
import { ArrowRight, ChevronLeft, ChevronRight, Search, Stethoscope, UserPlus, Users } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { EmptyState } from '@/components/ui/EmptyState'
import { Avatar } from '@/components/ui/Avatar'

export type PatientRow = {
  id: string
  full_name: string
  patient_number: number | null
  age_label: string | null
  gender: string | null
  phone: string | null
  chief_complaint: string | null
  created_at: string | null
}

export type PatientsData = {
  patients: PatientRow[]
  q: string
  page: number
  pageSize: number
  total: number
  error: string | null
}

function registered(value: string | null) {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

function pageHref(q: string, page: number) {
  const params = new URLSearchParams()
  if (q) params.set('q', q)
  if (page > 1) params.set('page', String(page))
  const qs = params.toString()
  return qs ? `/patients?${qs}` : '/patients'
}

export function PatientsView({ patients, q, page, pageSize, total, error }: PatientsData) {
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1
  const to = Math.min(page * pageSize, total)
  const pages = Math.max(1, Math.ceil(total / pageSize))

  return (
    <div className="page">
      <PageHeader
        eyebrow="Records"
        title="Patients"
        description="Everyone registered at this clinic. Open a patient to see their complete report."
        actions={
          <>
            <Link href="/patients/new" className="btn-secondary">
              <UserPlus className="h-4 w-4" aria-hidden />
              Register patient
            </Link>
            <Link href="/consultations/new" className="btn-primary">
              <Stethoscope className="h-4 w-4" aria-hidden />
              New consultation
            </Link>
          </>
        }
      />

      {error && (
        <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
          {error}
        </div>
      )}

      <section className="card">
        <div className="flex flex-col gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <form role="search" className="relative w-full max-w-md" action="/patients">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden />
            <label htmlFor="patient-search" className="sr-only">
              Search patients by name
            </label>
            <input id="patient-search" name="q" defaultValue={q} className="input pl-10" placeholder="Search by patient name…" autoComplete="off" />
          </form>
          <p className="text-xs text-muted">
            {total === 0 ? 'No patients' : `Showing ${from}–${to} of ${total.toLocaleString('en-IN')}`}
            {q && (
              <>
                {' '}
                for <span className="font-semibold text-ink">&ldquo;{q}&rdquo;</span> ·{' '}
                <Link href="/patients" className="link">
                  Clear
                </Link>
              </>
            )}
          </p>
        </div>

        {patients.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title={q ? 'No matching patients' : 'No patients yet'}
            description={q ? 'Check the spelling or search by a different part of the name.' : 'Patients appear here after they check in with your intake link or you register them.'}
            action={
              !q && (
                <Link href="/patients/new" className="btn-primary btn-sm">
                  Register first patient
                </Link>
              )
            }
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Patient</th>
                  <th className="hidden sm:table-cell">Age · Sex</th>
                  <th className="hidden lg:table-cell">Phone</th>
                  <th className="hidden xl:table-cell">Last reason for visit</th>
                  <th className="hidden md:table-cell">Registered</th>
                  <th className="text-right">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {patients.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div className="flex items-center gap-3">
                        <Avatar name={p.full_name} />
                        <div className="min-w-0">
                          <Link href={`/patients/${p.id}`} className="block truncate font-semibold text-ink hover:text-brand-700">
                            {p.full_name}
                          </Link>
                          {p.patient_number !== null && <p className="font-mono text-[11px] text-subtle">#{p.patient_number}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="hidden whitespace-nowrap sm:table-cell">
                      {[p.age_label, p.gender ? p.gender.charAt(0).toUpperCase() + p.gender.slice(1) : null].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="hidden whitespace-nowrap font-mono text-xs lg:table-cell">{p.phone || <span className="font-sans text-subtle">—</span>}</td>
                    <td className="hidden xl:table-cell">
                      <p className="max-w-[18rem] truncate text-ink-soft" title={p.chief_complaint ?? undefined}>
                        {p.chief_complaint || <span className="text-subtle">—</span>}
                      </p>
                    </td>
                    <td className="hidden whitespace-nowrap text-xs text-muted md:table-cell">{registered(p.created_at)}</td>
                    <td className="text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Link href={`/consultations/new?patient_id=${p.id}`} className="btn-secondary btn-sm">
                          <Stethoscope className="h-3.5 w-3.5" aria-hidden />
                          <span className="hidden sm:inline">Consult</span>
                        </Link>
                        <Link href={`/patients/${p.id}`} className="btn-ghost btn-sm" aria-label={`Open report for ${p.full_name}`}>
                          Report
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pages > 1 && (
          <nav aria-label="Pagination" className="flex items-center justify-between border-t border-line px-5 py-3 sm:px-6">
            <p className="text-xs text-muted">
              Page {page} of {pages}
            </p>
            <div className="flex gap-2">
              {page > 1 ? (
                <Link href={pageHref(q, page - 1)} className="btn-secondary btn-sm">
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
                  Previous
                </Link>
              ) : (
                <span className="btn-secondary btn-sm pointer-events-none opacity-50">
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
                  Previous
                </span>
              )}
              {page < pages ? (
                <Link href={pageHref(q, page + 1)} className="btn-secondary btn-sm">
                  Next
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              ) : (
                <span className="btn-secondary btn-sm pointer-events-none opacity-50">
                  Next
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden />
                </span>
              )}
            </div>
          </nav>
        )}
      </section>
    </div>
  )
}
