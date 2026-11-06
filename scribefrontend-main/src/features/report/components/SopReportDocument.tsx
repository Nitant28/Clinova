import { BadgeCheck, FileWarning, ImageIcon } from 'lucide-react'
import { LogoMark } from '@/components/ui/Logo'
import MediaGallery, { type ClinicalMediaItem } from '@/features/documents/components/MediaGallery'
import { formatIcd10, type MedicationStatus, type ReportItem, type SopReport } from '../sop'

export type SopDocumentMeta = {
  clinicName: string
  department: string
  /** Null when the treating doctor is a colleague whose name is not on the record (legacy reports). */
  doctorName: string | null
  registrationNumber: string | null
  signed: boolean
  signedAt: string | null
  encounterAt: string
  queueToken?: string | null
  patient: { name: string; ageLabel: string | null; gender: string | null; patientId: string | null; phone: string | null; allergies: string | null }
}

const fmt = (value: string | null) =>
  value ? new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }) : '—'

const doctor = (name: string | null) => (name ? `Dr. ${name.replace(/^Dr\.?\s*/i, '')}` : '—')

function Heading({ n, title }: { n: number; title: string }) {
  return (
    <h3 className="mb-3 flex items-center gap-2 border-b border-line pb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-brand-700">
      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-50 text-[10px] text-brand-700 ring-1 ring-inset ring-brand-100">{n}</span>
      {title}
    </h3>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-1.5 md:grid-cols-[180px_1fr] md:gap-4 print:grid-cols-[180px_1fr]">
      <p className="text-xs font-semibold text-muted">{label}</p>
      <div className="text-sm text-ink">{children}</div>
    </div>
  )
}

function Items({ items, empty = 'Not recorded' }: { items: ReportItem[]; empty?: string }) {
  if (!items.length) return <span className="text-muted">{empty}</span>
  return (
    <ul className="list-disc space-y-0.5 pl-4 marker:text-brand-300">
      {items.map((i, n) => (
        <li key={n}>{i.text}</li>
      ))}
    </ul>
  )
}

const MED_STATUS: Record<MedicationStatus, { label: string; cls: string }> = {
  continue: { label: 'Continue', cls: 'bg-slate-50 text-slate-600 ring-slate-200' },
  changed: { label: 'Changed', cls: 'bg-amber-50 text-amber-800 ring-amber-200' },
  stopped: { label: 'Stopped', cls: 'bg-rose-50 text-rose-700 ring-rose-200' },
}

/** Print-ready OPD report in the clinic's SOP format. Only a signed report is a clinical record. */
export function SopReportDocument({ report, meta, media }: { report: SopReport; meta: SopDocumentMeta; media?: ClinicalMediaItem[] }) {
  const { patient } = meta
  return (
    <article className="relative overflow-hidden rounded-2xl border border-line bg-white shadow-card print:rounded-none print:border-0 print:shadow-none">
      <div className="h-1.5 bg-brand-gradient print:hidden" aria-hidden />
      <div className="space-y-7 p-6 sm:p-10">
        <header className="flex flex-col gap-5 border-b border-line pb-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <LogoMark size={40} />
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight text-ink">{meta.clinicName}</h2>
              <p className="text-xs text-muted">OPD consultation report</p>
            </div>
          </div>
          <div className="text-left sm:text-right">
            {meta.signed ? (
              <span className="badge-green">
                <BadgeCheck className="h-3.5 w-3.5" aria-hidden />
                Signed record
              </span>
            ) : (
              <span className="badge-amber">
                <FileWarning className="h-3.5 w-3.5" aria-hidden />
                Draft — not signed
              </span>
            )}
            {meta.queueToken && <p className="mt-2 text-xs text-muted">Token {meta.queueToken}</p>}
          </div>
        </header>

        {report.consultant_summary?.text && (
          <section className="break-inside-avoid rounded-xl border border-brand-100 bg-brand-50/50 p-4" aria-labelledby="consultant-summary-title">
            <h3 id="consultant-summary-title" className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-brand-700">
              Consultant summary
            </h3>
            <p className="text-sm leading-relaxed text-ink">{report.consultant_summary.text}</p>
          </section>
        )}

        <section className="break-inside-avoid">
          <Heading n={1} title="Administrative & demographics" />
          <div className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-xl border border-line bg-surface-raised p-4 text-sm 2xl:grid-cols-4 print:grid-cols-4">
            {[
              ['Patient', patient.name],
              ['Age · Gender', [patient.ageLabel, patient.gender ? patient.gender.charAt(0).toUpperCase() + patient.gender.slice(1) : null].filter(Boolean).join(' · ') || '—'],
              ['Patient ID', patient.patientId ?? '—'],
              ['Allergies', patient.allergies || 'None reported'],
              ['Date & time', fmt(meta.encounterAt)],
              ['Department / clinic', meta.department],
              ['Treating consultant', doctor(meta.doctorName)],
              ['Phone', patient.phone ?? '—'],
            ].map(([k, v]) => (
              <div key={k} className="min-w-0">
                <p className="text-[11px] font-medium text-muted">{k}</p>
                <p className={k === 'Allergies' && patient.allergies ? 'font-semibold text-rose-700' : 'font-medium text-ink'}>{v}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="break-inside-avoid">
          <Heading n={2} title="Clinical presentation" />
          <Row label="Chief complaint">
            <Items items={report.chief_complaints} />
          </Row>
          {report.past_history.length > 0 && (
            <Row label="Past history">
              <Items items={report.past_history} />
            </Row>
          )}
          {report.examination.length > 0 && (
            <Row label="Physical examination">
              <Items items={report.examination} />
            </Row>
          )}
          <Row label="Diagnosis">
            {report.diagnoses.length ? (
              <ul className="space-y-1">
                {report.diagnoses.map((d, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-2 font-semibold">
                    {d.name}
                    {d.code && <span className="rounded-md bg-brand-50 px-2 py-0.5 font-mono text-xs font-bold text-brand-700 ring-1 ring-inset ring-brand-100">ICD-10 {formatIcd10(d.code)}</span>}
                    <span className="text-xs font-medium capitalize text-muted">{d.status}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <span className="text-muted">Not recorded</span>
            )}
          </Row>
        </section>

        {(report.investigations.length > 0 || report.procedures.length > 0) && (
          <section className="break-inside-avoid">
            <Heading n={3} title="Interventions & results" />
            {report.investigations.length > 0 && (
              <Row label="Investigations">
                <Items items={report.investigations} />
              </Row>
            )}
            {report.procedures.length > 0 && (
              <Row label="Procedures performed">
                <Items items={report.procedures} />
              </Row>
            )}
          </section>
        )}

        <section className="break-inside-avoid">
          <Heading n={4} title="Plan of care" />
          {report.current_medications.length > 0 && (
            <Row label="Medication reconciliation">
              <ul className="space-y-1">
                {report.current_medications.map((m, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-2">
                    <span className={m.status === 'stopped' ? 'line-through decoration-rose-400' : undefined}>{m.text}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ring-1 ring-inset ${MED_STATUS[m.status].cls}`}>{MED_STATUS[m.status].label}</span>
                  </li>
                ))}
              </ul>
            </Row>
          )}
          <div className="py-1.5">
            <p className="mb-2 text-xs font-semibold text-muted">Prescription</p>
            {report.no_medication || report.prescriptions.length === 0 ? (
              <p className="text-sm text-muted">No medicines prescribed.</p>
            ) : (
              <div className="overflow-hidden rounded-xl border border-line">
                <table className="w-full text-left text-sm">
                  <thead className="bg-surface-raised text-[11px] uppercase tracking-wider text-muted">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Drug</th>
                      <th className="px-3 py-2 font-semibold">Dose</th>
                      <th className="px-3 py-2 font-semibold">Frequency</th>
                      <th className="hidden px-3 py-2 font-semibold sm:table-cell">Route</th>
                      <th className="px-3 py-2 font-semibold">Duration</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {report.prescriptions.map((m) => (
                      <tr key={m.id}>
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-ink">{m.name}</p>
                          {m.composition && <p className="text-[11px] text-muted">{m.composition}</p>}
                          {m.instructions && <p className="text-[11px] text-ink-soft">{m.instructions}</p>}
                        </td>
                        <td className="px-3 py-2.5 text-ink-soft">{m.dose || '—'}</td>
                        <td className="px-3 py-2.5 text-ink-soft">{m.frequency || '—'}</td>
                        <td className="hidden px-3 py-2.5 text-ink-soft sm:table-cell">{m.route || '—'}</td>
                        <td className="px-3 py-2.5 text-ink-soft">{m.duration || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {report.safety_overrides.length > 0 && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50/60 p-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700">Medication safety alerts acknowledged by the prescriber</p>
                <ul className="mt-1 space-y-0.5 text-sm text-rose-900">
                  {report.safety_overrides.map((o) => (
                    <li key={o.alert_id}>
                      <span className="font-semibold">{o.title}</span> — {o.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {report.safety_check && (
              <p className="mt-2 text-[11px] text-subtle">
                Checked for interactions, allergies and contraindications before signing (MediKiosk reference {report.safety_check.version}).
              </p>
            )}
          </div>
          {report.advice.length > 0 && (
            <Row label="Advice & diet">
              <Items items={report.advice} />
            </Row>
          )}
          <Row label="Follow-up">
            {report.follow_up ? <span className="font-semibold">{report.follow_up.text}</span> : <span className="text-muted">Not recorded</span>}
          </Row>
        </section>

        <section className="break-inside-avoid">
          <Heading n={5} title="Safety & sign-off" />
          {report.red_flags.length > 0 && (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-4">
              <p className="mb-1.5 text-xs font-bold uppercase tracking-wider text-rose-700">Seek urgent care if</p>
              <ul className="list-disc space-y-0.5 pl-4 text-sm text-rose-900 marker:text-rose-400">
                {report.red_flags.map((r, i) => (
                  <li key={i}>{r.text}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <p className="max-w-sm text-[11px] leading-relaxed text-subtle">
              {meta.signed
                ? 'Electronically signed by the treating consultant. AI-assisted content was reviewed before signing.'
                : 'Unsigned draft. Not a clinical record and must not be shared with the patient.'}
            </p>
            <div className="text-left sm:text-right">
              <div className="h-10 font-display text-lg italic text-brand-800">{meta.signed && meta.doctorName ? doctor(meta.doctorName) : ''}</div>
              <div className="w-64 border-t border-line-strong pt-1 sm:ml-auto">
                <p className="text-xs font-semibold text-ink">{meta.signed ? (meta.doctorName ? doctor(meta.doctorName) : 'Treating consultant') : 'Signature pending'}</p>
                {meta.registrationNumber && <p className="text-[11px] text-muted">Reg. No. {meta.registrationNumber}</p>}
                {meta.signed && <p className="text-[11px] text-muted">Signed {fmt(meta.signedAt)}</p>}
              </div>
            </div>
          </div>
        </section>
        {media && (
          <section className="break-inside-avoid" aria-labelledby="media-title">
            <h3 id="media-title" className="mb-3 flex items-center gap-2 border-b border-line pb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-brand-700">
              <ImageIcon className="h-3.5 w-3.5" aria-hidden />
              Photos &amp; videos
            </h3>
            {media.length ? <MediaGallery media={media} /> : <p className="text-sm text-muted">No photos or videos for this patient.</p>}
          </section>
        )}
      </div>
    </article>
  )
}
