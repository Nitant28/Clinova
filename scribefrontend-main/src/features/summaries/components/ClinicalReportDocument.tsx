import { BadgeCheck, FileWarning } from 'lucide-react'
import { LogoMark } from '@/components/ui/Logo'
import type { PrescriptionItem } from '@/features/medications/prescription'

export type ReportDocumentProps = {
  clinicName: string
  doctorName: string | null
  signed: boolean
  signedAt: string | null
  consultationDate: string
  queueToken?: string | null
  patient: {
    name: string
    ageLabel: string | null
    dobLabel: string | null
    gender: string | null
    phone: string | null
    allergies: string | null
  }
  complaint: string | null
  examination: string | null
  diagnosis: { name: string | null; code: string | null; status: string | null }
  prescriptions: PrescriptionItem[]
  note: string | null
}

function fmt(value: string | null, withTime = false) {
  if (!value) return '—'
  return new Date(value).toLocaleString('en-IN', withTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' })
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="break-inside-avoid">
      <h3 className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-brand-700">{title}</h3>
      {children}
    </section>
  )
}

/** Print-ready clinical report. Only a signed consultation is presented as a record. */
export function ClinicalReportDocument(props: ReportDocumentProps) {
  const { patient, diagnosis } = props
  const icd = diagnosis.code ? (diagnosis.code.length > 3 ? `${diagnosis.code.slice(0, 3)}.${diagnosis.code.slice(3)}` : diagnosis.code) : null
  return (
    <article className="relative overflow-hidden rounded-2xl border border-line bg-white shadow-card print:rounded-none print:border-0 print:shadow-none">
      <div className="h-1.5 bg-brand-gradient print:hidden" aria-hidden />
      <div className="space-y-7 p-6 sm:p-10">
        <header className="flex flex-col gap-5 border-b border-line pb-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <LogoMark size={40} />
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight text-ink">{props.clinicName}</h2>
              <p className="text-xs text-muted">Otolaryngology (ENT) · Consultation report</p>
              {props.doctorName && <p className="mt-1 text-xs text-ink-soft">Clinician: Dr. {props.doctorName.replace(/^Dr\.?\s*/i, '')}</p>}
            </div>
          </div>
          <div className="text-left sm:text-right">
            {props.signed ? (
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
            <p className="mt-2 text-xs text-muted">Visit: {fmt(props.consultationDate, true)}</p>
            {props.queueToken && <p className="text-xs text-muted">Token {props.queueToken}</p>}
          </div>
        </header>

        <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-xl border border-line bg-surface-raised p-4 text-sm sm:grid-cols-4">
          <div>
            <p className="text-[11px] font-medium text-muted">Patient</p>
            <p className="font-semibold text-ink">{patient.name}</p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-muted">Age · Sex</p>
            <p className="text-ink">{[patient.ageLabel, patient.gender ? patient.gender.charAt(0).toUpperCase() + patient.gender.slice(1) : null].filter(Boolean).join(' · ') || '—'}</p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-muted">Date of birth</p>
            <p className="text-ink">{patient.dobLabel || '—'}</p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-muted">Reported allergies</p>
            <p className={patient.allergies ? 'font-semibold text-rose-700' : 'text-ink'}>{patient.allergies || 'None reported'}</p>
          </div>
        </div>

        <Section title="Presenting complaint (patient-reported)">
          <p className="text-sm leading-relaxed text-ink-soft">{props.complaint || 'Not recorded'}</p>
        </Section>

        <Section title={`Diagnosis${diagnosis.status ? ` · ${diagnosis.status === 'confirmed' ? 'confirmed' : 'working'}` : ''}`}>
          {diagnosis.name ? (
            <p className="flex flex-wrap items-center gap-2 text-base font-semibold text-ink">
              {diagnosis.name}
              {icd && <span className="rounded-md bg-brand-50 px-2 py-0.5 font-mono text-xs font-bold text-brand-700 ring-1 ring-inset ring-brand-100">ICD-10 {icd}</span>}
            </p>
          ) : (
            <p className="text-sm text-muted">Not recorded</p>
          )}
        </Section>

        {props.examination && (
          <Section title="Examination">
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink-soft">{props.examination}</p>
          </Section>
        )}

        <Section title="Prescription">
          {props.prescriptions.length === 0 ? (
            <p className="text-sm text-muted">No medicines prescribed.</p>
          ) : (
            <div className="overflow-hidden rounded-xl border border-line">
              <table className="w-full text-left text-sm">
                <thead className="bg-surface-raised text-[11px] uppercase tracking-wider text-muted">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Medicine</th>
                    <th className="px-3 py-2 font-semibold">Dose</th>
                    <th className="hidden px-3 py-2 font-semibold sm:table-cell">Route</th>
                    <th className="px-3 py-2 font-semibold">Frequency</th>
                    <th className="hidden px-3 py-2 font-semibold sm:table-cell">Duration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {props.prescriptions.map((m) => (
                    <tr key={m.id}>
                      <td className="px-3 py-2.5">
                        <p className="font-semibold text-ink">{m.name}</p>
                        {m.composition && <p className="text-[11px] text-muted">{m.composition}</p>}
                        {m.instructions && <p className="text-[11px] text-ink-soft">{m.instructions}</p>}
                      </td>
                      <td className="px-3 py-2.5 text-ink-soft">{m.dose || '—'}</td>
                      <td className="hidden px-3 py-2.5 text-ink-soft sm:table-cell">{m.route || '—'}</td>
                      <td className="px-3 py-2.5 text-ink-soft">{m.frequency || '—'}</td>
                      <td className="hidden px-3 py-2.5 text-ink-soft sm:table-cell">{m.duration || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>

        <Section title="Clinical note">
          <div className="note-display rounded-xl border border-line bg-surface-raised p-4 text-ink-soft">{props.note || 'No note recorded.'}</div>
        </Section>

        <footer className="flex flex-col gap-6 border-t border-line pt-6 sm:flex-row sm:items-end sm:justify-between">
          <p className="max-w-sm text-[11px] leading-relaxed text-subtle">
            {props.signed
              ? 'Electronically signed by the treating clinician. AI-assisted content was reviewed before signing.'
              : 'Unsigned draft. Not a clinical record and must not be shared with the patient.'}
          </p>
          <div className="text-left sm:text-right">
            <div className="h-10 font-display text-lg italic text-brand-800">{props.signed && props.doctorName ? `Dr. ${props.doctorName.replace(/^Dr\.?\s*/i, '')}` : ''}</div>
            <div className="w-56 border-t border-line-strong pt-1 sm:ml-auto">
              <p className="text-xs font-semibold text-ink">{props.signed ? 'Signed' : 'Signature pending'}</p>
              {props.signed && <p className="text-[11px] text-muted">{fmt(props.signedAt, true)}</p>}
            </div>
          </div>
        </footer>
      </div>
    </article>
  )
}
