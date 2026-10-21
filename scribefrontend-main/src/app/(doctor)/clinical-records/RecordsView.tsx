import Link from 'next/link'
import { ArrowRight, FileSignature, Search } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { EmptyState } from '@/components/ui/EmptyState'
import { Avatar } from '@/components/ui/Avatar'

export type RecordRow = {
  id: string
  consultation_date: string
  finalized_at: string | null
  diagnosis_name: string | null
  diagnosis_code: string | null
  diagnosis_status: string | null
  note_excerpt: string | null
  patient_name: string
  patient_meta: string | null
  patient_number: number | null
}

export type RecordsData = { records: RecordRow[]; q: string; error: string | null; limited: boolean }

function date(value: string | null) {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function RecordsView({ records, q, error, limited }: RecordsData) {
  return (
    <div className="page">
      <PageHeader
        eyebrow="Archive"
        title="Clinical records"
        description="Signed consultations. These records are read-only and the raw transcript has been removed."
      />

      {error && (
        <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
          {error}
        </div>
      )}

      <section className="card">
        <div className="flex flex-col gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <form role="search" action="/clinical-records" className="relative w-full max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden />
            <label htmlFor="records-search" className="sr-only">
              Search records
            </label>
            <input id="records-search" name="q" defaultValue={q} className="input pl-10" placeholder="Patient, diagnosis or ICD-10 code…" autoComplete="off" />
          </form>
          <p className="text-xs text-muted">
            {records.length} record{records.length === 1 ? '' : 's'}
            {limited && ' (most recent)'}
            {q && (
              <>
                {' '}
                ·{' '}
                <Link href="/clinical-records" className="link">
                  Clear search
                </Link>
              </>
            )}
          </p>
        </div>

        {records.length === 0 ? (
          <EmptyState
            icon={<FileSignature className="h-5 w-5" />}
            title={q ? 'No records match your search' : 'No signed records yet'}
            description={q ? 'Search by patient name, diagnosis or ICD-10 code.' : 'Consultations appear here once the doctor signs the note.'}
          />
        ) : (
          <ul className="divide-y divide-line">
            {records.map((r) => (
              <li key={r.id}>
                <Link href={`/consultations/${r.id}`} className="group flex flex-col gap-3 px-5 py-4 transition hover:bg-brand-50/30 sm:flex-row sm:items-center sm:px-6">
                  <div className="flex min-w-0 items-center gap-3 sm:w-64">
                    <Avatar name={r.patient_name} />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink">{r.patient_name}</p>
                      <p className="truncate text-xs text-muted">
                        {[r.patient_number !== null ? `#${r.patient_number}` : null, r.patient_meta].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">
                      {r.diagnosis_name || 'Diagnosis not recorded'}
                      {r.diagnosis_code && <span className="ml-2 font-mono text-xs text-brand-600">{r.diagnosis_code}</span>}
                    </p>
                    {r.note_excerpt && <p className="mt-0.5 line-clamp-1 text-xs text-muted">{r.note_excerpt}</p>}
                  </div>
                  <div className="flex items-center gap-3 sm:justify-end">
                    {r.diagnosis_status && <span className={r.diagnosis_status === 'confirmed' ? 'badge-green' : 'badge-amber'}>{r.diagnosis_status === 'confirmed' ? 'Confirmed' : 'Working'}</span>}
                    <div className="text-right">
                      <p className="whitespace-nowrap text-xs font-medium text-ink-soft">Signed {date(r.finalized_at ?? r.consultation_date)}</p>
                      <p className="text-[11px] text-subtle">Visit {date(r.consultation_date)}</p>
                    </div>
                    <ArrowRight className="h-4 w-4 text-subtle transition group-hover:translate-x-0.5 group-hover:text-brand-600" aria-hidden />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
