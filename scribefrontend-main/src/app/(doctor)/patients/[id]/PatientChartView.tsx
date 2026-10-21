import Link from 'next/link'
import {
  AlertTriangle,
  ArrowRight,
  Cake,
  ClipboardList,
  FileText,
  Image as ImageIcon,
  Languages,
  Mail,
  Phone,
  Pill,
  ShieldCheck,
  Stethoscope,
  UserRound,
} from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { CardHeader } from '@/components/ui/Card'
import { StatusPill } from '@/components/ui/StatusPill'
import { EmptyState } from '@/components/ui/EmptyState'
import { Avatar } from '@/components/ui/Avatar'
import ClinicalMediaPanel from '@/features/documents/components/ClinicalMediaPanel'
import type { ClinicalMediaItem } from '@/features/documents/components/MediaGallery'

export type ChartPatient = {
  id: string
  full_name: string
  patient_number: number | null
  age_label: string | null
  dob_label: string | null
  gender: string | null
  phone: string | null
  email: string | null
  preferred_language: string | null
  address: string | null
  emergency_contact: string | null
  chief_complaint: string | null
  symptoms_description: string | null
  symptom_duration: string | null
  symptom_severity: string | null
  known_allergies: string | null
  reported_medications: string | null
  prior_treatment: string | null
  created_at: string | null
}

export type ChartConsultation = {
  id: string
  consultation_date: string
  chief_complaint: string | null
  diagnosis_name: string | null
  diagnosis_code: string | null
  status: string
  medications: string[]
}

export type ChartConsent = { id: string; consent_type: string; status: string; granted_at: string | null; method: string | null }

export type PatientChartData = {
  patient: ChartPatient
  consultations: ChartConsultation[]
  consents: ChartConsent[]
  media: ClinicalMediaItem[]
}

const CONSENT_LABELS: Record<string, string> = {
  PATIENT_DATA_COLLECTION: 'Data collection',
  CONSULTATION_RECORDING: 'Consultation recording',
  CLINICAL_DOCUMENTATION: 'Clinical documentation',
  AI_PROCESSING: 'AI processing',
}

function date(value: string | null) {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

function Fact({ icon, label, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-2.5">
      <span className="mt-0.5 text-subtle">{icon}</span>
      <div className="min-w-0 flex-1">
        <dt className="text-xs text-muted">{label}</dt>
        <dd className="mt-0.5 break-words text-sm font-medium text-ink">{value || <span className="font-normal text-subtle">Not recorded</span>}</dd>
      </div>
    </div>
  )
}

export function PatientChartView({ patient, consultations, consents, media }: PatientChartData) {
  const gender = patient.gender ? patient.gender.charAt(0).toUpperCase() + patient.gender.slice(1) : null
  return (
    <div className="page">
      <PageHeader
        breadcrumbs={[{ label: 'Patients', href: '/patients' }, { label: patient.full_name }]}
        title={
          <span className="flex flex-wrap items-center gap-3">
            <Avatar name={patient.full_name} size="lg" />
            <span>{patient.full_name}</span>
            {patient.patient_number !== null && <span className="badge-blue font-mono">#{patient.patient_number}</span>}
          </span>
        }
        description={[patient.age_label, gender, `Registered ${date(patient.created_at)}`].filter(Boolean).join(' · ')}
        actions={
          <Link href={`/consultations/new?patient_id=${patient.id}`} className="btn-primary">
            <Stethoscope className="h-4 w-4" aria-hidden />
            Start consultation
          </Link>
        }
      />

      {patient.known_allergies && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4" role="alert">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" aria-hidden />
          <div>
            <p className="text-sm font-semibold text-rose-900">Reported allergies</p>
            <p className="text-sm text-rose-800">{patient.known_allergies}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-4">
          <section className="card">
            <CardHeader title="Demographics" icon={<UserRound className="h-[18px] w-[18px]" />} />
            <dl className="divide-y divide-line px-5 py-2 sm:px-6">
              <Fact icon={<Cake className="h-4 w-4" />} label="Date of birth" value={[patient.dob_label, patient.age_label].filter(Boolean).join(' · ')} />
              <Fact icon={<Phone className="h-4 w-4" />} label="Phone" value={patient.phone} />
              <Fact icon={<Mail className="h-4 w-4" />} label="Email" value={patient.email} />
              <Fact icon={<Languages className="h-4 w-4" />} label="Preferred language" value={patient.preferred_language?.toUpperCase()} />
              <Fact icon={<UserRound className="h-4 w-4" />} label="Emergency contact" value={patient.emergency_contact} />
            </dl>
          </section>

          <section className="card">
            <CardHeader title="Intake history" description="Reported by the patient — not clinically verified" icon={<ClipboardList className="h-[18px] w-[18px]" />} />
            <div className="space-y-4 px-5 py-5 sm:px-6">
              <div>
                <p className="text-xs font-medium text-muted">Reason for visit</p>
                <p className="mt-1 rounded-xl border border-amber-200 bg-amber-50/60 px-3.5 py-2.5 text-sm text-amber-950">
                  {patient.chief_complaint || 'Not provided'}
                </p>
              </div>
              {patient.symptoms_description && (
                <div>
                  <p className="text-xs font-medium text-muted">Description</p>
                  <p className="mt-1 text-sm leading-relaxed text-ink-soft">{patient.symptoms_description}</p>
                </div>
              )}
              {(patient.symptom_duration || patient.symptom_severity) && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="panel-muted px-3 py-2.5">
                    <p className="text-[11px] text-muted">Started</p>
                    <p className="text-sm font-medium text-ink">{patient.symptom_duration || '—'}</p>
                  </div>
                  <div className="panel-muted px-3 py-2.5">
                    <p className="text-[11px] text-muted">Severity</p>
                    <p className="text-sm font-medium text-ink">{patient.symptom_severity || '—'}</p>
                  </div>
                </div>
              )}
              <dl className="space-y-2.5 text-sm">
                <div>
                  <dt className="text-xs text-muted">Current medications</dt>
                  <dd className="text-ink-soft">{patient.reported_medications || <span className="text-subtle">Not reported</span>}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Prior treatment</dt>
                  <dd className="text-ink-soft">{patient.prior_treatment || <span className="text-subtle">Not reported</span>}</dd>
                </div>
                {!patient.known_allergies && (
                  <div>
                    <dt className="text-xs text-muted">Allergies</dt>
                    <dd className="text-subtle">Not reported — confirm with the patient</dd>
                  </div>
                )}
              </dl>
            </div>
          </section>

          <section className="card">
            <CardHeader title="Consent" description={`${consents.length} record${consents.length === 1 ? '' : 's'}`} icon={<ShieldCheck className="h-[18px] w-[18px]" />} />
            {consents.length === 0 ? (
              <p className="px-6 py-5 text-sm text-muted">No consent recorded yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {consents.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-3 px-5 py-3 sm:px-6">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink">{CONSENT_LABELS[c.consent_type] ?? c.consent_type}</p>
                      <p className="text-xs text-muted">
                        {date(c.granted_at)} · {c.method === 'patient_portal_link' ? 'Patient intake form' : 'Doctor-mediated'}
                      </p>
                    </div>
                    {c.status === 'active' ? <span className="badge-green">Active</span> : <span className="badge-gray">Withdrawn</span>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="space-y-6 lg:col-span-8">
          <section className="card">
            <CardHeader
              title="Consultations"
              description={`${consultations.length} visit${consultations.length === 1 ? '' : 's'}`}
              icon={<FileText className="h-[18px] w-[18px]" />}
            />
            {consultations.length === 0 ? (
              <EmptyState
                compact
                icon={<Stethoscope className="h-5 w-5" />}
                title="No consultations yet"
                description="The first visit will appear here once started."
                action={
                  <Link href={`/consultations/new?patient_id=${patient.id}`} className="btn-primary btn-sm">
                    Start consultation
                  </Link>
                }
              />
            ) : (
              <ol className="relative space-y-1 px-5 py-4 sm:px-6">
                {consultations.map((c, i) => (
                  <li key={c.id} className="relative flex gap-4 pb-4 last:pb-0">
                    {i < consultations.length - 1 && <span className="absolute left-[11px] top-7 h-[calc(100%-1rem)] w-px bg-line" aria-hidden />}
                    <span className="mt-1.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-50 ring-4 ring-white">
                      <span className="h-2 w-2 rounded-full bg-brand-500" />
                    </span>
                    <Link
                      href={`/consultations/${c.id}`}
                      className="group block flex-1 rounded-xl border border-line px-4 py-3 transition hover:border-brand-200 hover:bg-brand-50/30"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-ink">
                            {c.diagnosis_name || c.chief_complaint || 'Consultation'}
                            {c.diagnosis_code && <span className="ml-2 font-mono text-xs font-medium text-brand-600">{c.diagnosis_code}</span>}
                          </p>
                          <p className="mt-0.5 text-xs text-muted">{date(c.consultation_date)}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusPill status={c.status} />
                          <ArrowRight className="h-4 w-4 text-subtle transition group-hover:translate-x-0.5 group-hover:text-brand-600" aria-hidden />
                        </div>
                      </div>
                      {c.medications.length > 0 && (
                        <p className="mt-2 flex items-start gap-1.5 text-xs text-ink-soft">
                          <Pill className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden />
                          {c.medications.join(', ')}
                        </p>
                      )}
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="card">
            <CardHeader title="Photos, videos & documents" description="Private to this clinic" icon={<ImageIcon className="h-[18px] w-[18px]" />} />
            <div className="card-body">
              <ClinicalMediaPanel patientId={patient.id} initialMedia={media} />
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
