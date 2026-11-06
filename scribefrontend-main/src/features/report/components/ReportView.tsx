import Link from 'next/link'
import { ArrowLeft, CalendarClock, ImageIcon, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ui } from '@/components/ui/clinical-theme'
import MediaGallery, { type ClinicalMediaItem } from '@/features/documents/components/MediaGallery'
import SendReportActions from './SendReportActions'
import { SopReportDocument, type SopDocumentMeta } from './SopReportDocument'
import type { SopReport } from '../sop'

export type VisitLink = { id: string; date: string; diagnosis: string | null; signed: boolean; current: boolean; summary?: string | null }

const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' })

/**
 * The patient's complete record on one screen: the selected visit's report (SOP format), every visit,
 * and all photos and videos. Used by both the patient and the consultation pages.
 */
export function ReportView({
  report,
  meta,
  reportText,
  patient,
  checkIn,
  media,
  visits,
  backHref,
  backLabel,
}: {
  report: SopReport | null
  meta: SopDocumentMeta
  reportText: string | null
  patient: { id: string; phone: string | null; email: string | null }
  /** What the patient entered at self check-in; shown when there is no visit yet. */
  checkIn?: { complaint: string | null; medications: string | null; allergies: string | null }
  media: ClinicalMediaItem[]
  visits: VisitLink[]
  backHref: string
  backLabel: string
}) {
  const current = visits.find((v) => v.current)
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 lg:px-8 lg:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={backHref} className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink">
          <ArrowLeft className="h-4 w-4" aria-hidden />
          {backLabel}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {meta.signed && reportText && <SendReportActions reportText={reportText} clinicName={meta.clinicName} phone={patient.phone} email={patient.email} />}
          {current && !current.signed && (
            <Link href={`/consultations/${current.id}`} className={ui.btnPrimary}>
              Continue report
            </Link>
          )}
          <Link href={`/consultations/new?patient_id=${patient.id}`} className={ui.btnSecondary}>
            <Plus className="h-4 w-4" aria-hidden />
            New consultation
          </Link>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px] print:block">
        <div className="min-w-0">
          {report ? (
            <SopReportDocument report={report} meta={meta} media={media} />
          ) : (
            <section className={ui.panel} aria-labelledby="checkin-title">
              <div className={ui.panelHeader}>
                <div>
                  <h2 id="checkin-title" className="font-display text-lg font-semibold text-ink">
                    {meta.patient.name}
                  </h2>
                  <p className="mt-1 text-xs text-muted">No consultation yet — start one to create the first report.</p>
                </div>
              </div>
              <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
                {[
                  ['Age · Gender', [meta.patient.ageLabel, meta.patient.gender ? meta.patient.gender.charAt(0).toUpperCase() + meta.patient.gender.slice(1) : null].filter(Boolean).join(' · ') || '—'],
                  ['Patient ID', meta.patient.patientId ?? '—'],
                  ['Phone', meta.patient.phone ?? '—'],
                  ['Token', meta.queueToken ?? '—'],
                  ['I am suffering from', checkIn?.complaint || 'Not filled at check-in'],
                  ['Current medicines', checkIn?.medications || 'None reported'],
                  ['Allergies', checkIn?.allergies || 'None reported'],
                ].map(([k, v]) => (
                  <div key={k} className={k === 'I am suffering from' ? 'sm:col-span-2' : undefined}>
                    <dt className={ui.label}>{k}</dt>
                    <dd className={cn('font-medium', k === 'Allergies' && checkIn?.allergies ? 'text-rose-700' : 'text-ink')}>{v}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-6 border-t border-line pt-5" aria-labelledby="media-title" role="region">
                <h3 id="media-title" className={cn(ui.panelTitle, 'mb-3 flex items-center gap-2')}>
                  <ImageIcon className="h-4 w-4 text-brand-600" aria-hidden />
                  Photos &amp; documents
                </h3>
                {media.length ? <MediaGallery media={media} /> : <p className="text-xs text-muted">None uploaded.</p>}
              </div>
            </section>
          )}
        </div>

        <aside className="space-y-4 print:hidden">
          <section className={ui.panel} aria-labelledby="visits-title">
            <h2 id="visits-title" className={cn(ui.panelTitle, 'mb-3 flex items-center gap-2')}>
              <CalendarClock className="h-4 w-4 text-brand-600" aria-hidden />
              Medical history
            </h2>
            {visits.length ? (
              <ul className="space-y-1">
                {visits.map((v) => (
                  <li key={v.id}>
                    <Link
                      href={`/patients/${patient.id}?visit=${v.id}`}
                      aria-current={v.current ? 'page' : undefined}
                      className={cn(
                        'block rounded-lg px-3 py-2 text-sm transition',
                        v.current ? 'bg-brand-50 ring-1 ring-inset ring-brand-200' : 'hover:bg-surface-raised',
                      )}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-ink">{day(v.date)}</span>
                        <span className={v.signed ? 'badge-green' : 'badge-amber'}>{v.signed ? 'Signed' : 'Draft'}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-xs font-medium text-ink-soft">{v.diagnosis || 'No diagnosis yet'}</span>
                      {v.summary && <span className="mt-1 line-clamp-3 block text-[11px] leading-relaxed text-muted">{v.summary}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted">No visits yet.</p>
            )}
          </section>
        </aside>
      </div>
    </div>
  )
}
