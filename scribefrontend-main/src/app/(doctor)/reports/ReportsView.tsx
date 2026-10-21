import Link from 'next/link'
import { BarChart3, Search } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { EmptyState } from '@/components/ui/EmptyState'
import { ClinicalReportDocument, type ReportDocumentProps } from '@/features/summaries/components/ClinicalReportDocument'
import { PrintButton } from './PrintButton'
import { cn } from '@/lib/utils'

export type ReportListItem = {
  id: string
  patient_name: string
  patient_number: number | null
  diagnosis_name: string | null
  chief_complaint: string | null
  consultation_date: string
}

export type ReportsData = {
  items: ReportListItem[]
  selectedId: string | null
  report: ReportDocumentProps | null
  q: string
  error: string | null
}

function date(value: string) {
  return new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

function itemHref(id: string, q: string) {
  const params = new URLSearchParams({ id })
  if (q) params.set('q', q)
  return `/reports?${params.toString()}`
}

export function ReportsView({ items, selectedId, report, q, error }: ReportsData) {
  return (
    <div className="page">
      <PageHeader
        eyebrow="Documents"
        title="Reports"
        description="Printable reports for signed consultations."
        actions={report ? <PrintButton /> : undefined}
        className="print:hidden"
      />

      {error && (
        <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 print:hidden" role="alert">
          {error}
        </div>
      )}

      {items.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<BarChart3 className="h-5 w-5" />}
            title={q ? 'No reports match your search' : 'No signed reports yet'}
            description="A report becomes available when a consultation is signed."
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <aside className="card overflow-hidden lg:col-span-4 print:hidden">
            <div className="border-b border-line p-4">
              <form role="search" action="/reports" className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden />
                <label htmlFor="report-search" className="sr-only">
                  Search reports
                </label>
                <input id="report-search" name="q" defaultValue={q} className="input pl-10" placeholder="Patient or diagnosis…" />
              </form>
            </div>
            <ul className="max-h-[70vh] divide-y divide-line overflow-y-auto">
              {items.map((r) => {
                const active = r.id === selectedId
                return (
                  <li key={r.id}>
                    <Link
                      href={itemHref(r.id, q)}
                      aria-current={active ? 'true' : undefined}
                      className={cn('block px-4 py-3.5 transition', active ? 'bg-brand-50' : 'hover:bg-slate-50')}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <p className={cn('truncate text-sm font-semibold', active ? 'text-brand-800' : 'text-ink')}>{r.patient_name}</p>
                        <span className="whitespace-nowrap text-[11px] text-subtle">{date(r.consultation_date)}</span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-muted">{r.diagnosis_name || r.chief_complaint || 'Consultation'}</p>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </aside>
          <div className="lg:col-span-8">{report ? <ClinicalReportDocument {...report} /> : null}</div>
        </div>
      )}
    </div>
  )
}
