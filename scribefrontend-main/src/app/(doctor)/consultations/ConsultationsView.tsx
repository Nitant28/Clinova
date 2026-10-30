import Link from 'next/link'
import { ArrowRight, ChevronLeft, ChevronRight, Stethoscope } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatusPill } from '@/components/ui/StatusPill'
import { EmptyState } from '@/components/ui/EmptyState'
import { Avatar } from '@/components/ui/Avatar'
import { cn } from '@/lib/utils'

export const CONSULTATION_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'open', label: 'In progress' },
  { key: 'signoff', label: 'Ready to sign' },
  { key: 'completed', label: 'Signed' },
  { key: 'attention', label: 'Needs attention' },
] as const

export type ConsultationFilter = (typeof CONSULTATION_FILTERS)[number]['key']

export type ConsultationListRow = {
  id: string
  patient_id: string
  patient_name: string
  status: string
  chief_complaint: string | null
  diagnosis_name: string | null
  diagnosis_code: string | null
  consultation_date: string
}

export type ConsultationsData = {
  rows: ConsultationListRow[]
  filter: ConsultationFilter
  page: number
  pageSize: number
  total: number
  error: string | null
}

function when(value: string) {
  const d = new Date(value)
  return {
    date: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
    time: d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
  }
}

function href(filter: ConsultationFilter, page = 1) {
  const params = new URLSearchParams()
  if (filter !== 'all') params.set('status', filter)
  if (page > 1) params.set('page', String(page))
  const qs = params.toString()
  return qs ? `/consultations?${qs}` : '/consultations'
}

export function ConsultationsView({ rows, filter, page, pageSize, total, error }: ConsultationsData) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  return (
    <div className="page">
      <PageHeader
        eyebrow="Clinical work"
        title="Consultations"
        description="Every encounter at this clinic — from consent and recording through to the signed note."
        actions={
          <Link href="/consultations/new" className="btn-primary">
            <Stethoscope className="h-4 w-4" aria-hidden />
            New consultation
          </Link>
        }
      />

      {error && (
        <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
          {error}
        </div>
      )}

      <section className="card">
        <div className="flex flex-col gap-3 border-b border-line px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <nav aria-label="Filter by status" className="-mx-1 flex gap-1 overflow-x-auto px-1">
            {CONSULTATION_FILTERS.map((f) => (
              <Link
                key={f.key}
                href={href(f.key)}
                aria-current={filter === f.key ? 'page' : undefined}
                className={cn(
                  'whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-medium transition',
                  filter === f.key ? 'bg-brand-600 text-white shadow-sm' : 'text-muted hover:bg-slate-50 hover:text-ink',
                )}
              >
                {f.label}
              </Link>
            ))}
          </nav>
          <p className="text-xs text-muted">{total.toLocaleString('en-IN')} consultation{total === 1 ? '' : 's'}</p>
        </div>

        {rows.length === 0 ? (
          <EmptyState
            icon={<Stethoscope className="h-5 w-5" />}
            title={filter === 'all' ? 'No consultations yet' : 'Nothing in this view'}
            description={filter === 'all' ? 'Start a consultation from the queue or a patient’s report.' : 'Try another status filter.'}
            action={
              filter === 'all' ? (
                <Link href="/consultations/new" className="btn-primary btn-sm">
                  Start consultation
                </Link>
              ) : (
                <Link href="/consultations" className="btn-secondary btn-sm">
                  Show all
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
                  <th className="hidden lg:table-cell">Diagnosis / reason</th>
                  <th className="hidden sm:table-cell">Date</th>
                  <th>Status</th>
                  <th className="text-right">
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => {
                  const w = when(c.consultation_date)
                  return (
                    <tr key={c.id}>
                      <td>
                        <div className="flex items-center gap-3">
                          <Avatar name={c.patient_name} size="sm" />
                          <div className="min-w-0">
                            <Link href={`/patients/${c.patient_id}`} className="block truncate font-semibold text-ink hover:text-brand-700">
                              {c.patient_name}
                            </Link>
                            <p className="truncate text-xs text-muted lg:hidden">{c.diagnosis_name || c.chief_complaint || '—'}</p>
                          </div>
                        </div>
                      </td>
                      <td className="hidden max-w-sm lg:table-cell">
                        {c.diagnosis_name ? (
                          <p className="truncate text-ink-soft">
                            {c.diagnosis_name}
                            {c.diagnosis_code && <span className="ml-1.5 font-mono text-xs text-brand-600">{c.diagnosis_code}</span>}
                          </p>
                        ) : (
                          <p className="truncate text-muted">{c.chief_complaint || 'No reason recorded'}</p>
                        )}
                      </td>
                      <td className="hidden whitespace-nowrap sm:table-cell">
                        <p className="text-sm text-ink-soft">{w.date}</p>
                        <p className="text-xs text-subtle">{w.time}</p>
                      </td>
                      <td>
                        <StatusPill status={c.status} />
                      </td>
                      <td className="text-right">
                        <Link href={`/consultations/${c.id}`} className="btn-ghost btn-sm">
                          Open
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                        </Link>
                      </td>
                    </tr>
                  )
                })}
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
              <Link href={href(filter, Math.max(1, page - 1))} aria-disabled={page <= 1} className={cn('btn-secondary btn-sm', page <= 1 && 'pointer-events-none opacity-50')}>
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
                Previous
              </Link>
              <Link href={href(filter, Math.min(pages, page + 1))} aria-disabled={page >= pages} className={cn('btn-secondary btn-sm', page >= pages && 'pointer-events-none opacity-50')}>
                Next
                <ChevronRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
          </nav>
        )}
      </section>
    </div>
  )
}
