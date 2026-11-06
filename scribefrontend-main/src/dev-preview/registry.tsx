import type { ReactNode } from 'react'
import { DashboardView } from '@/app/(doctor)/dashboard/DashboardView'
import { PatientsView } from '@/app/(doctor)/patients/PatientsView'
import { ConsultationsView } from '@/app/(doctor)/consultations/ConsultationsView'
import { AnalyticsView } from '@/app/(doctor)/analytics/AnalyticsView'
import { IntakeLinksView } from '@/app/(doctor)/intake-links/IntakeLinksView'
import { SettingsView } from '@/app/(doctor)/settings/SettingsView'
import PrivacyPage from '@/app/(doctor)/privacy/page'
import DoctorLoading from '@/app/(doctor)/loading'
import NewPatientForm from '@/features/patients/components/NewPatientForm'
import ConsultationWizard from '@/features/encounters/components/ConsultationWizard'
import { MedicationSafetyPreview } from './MedicationSafetyPreview'
import { ReportView } from '@/features/report/components/ReportView'
import type { SopDocumentMeta } from '@/features/report/components/SopReportDocument'
import type { SopReport } from '@/features/report/sop'
import { emptyTranscriptDocument, serializeTranscriptDocument } from '@/lib/transcript/document'
import LoginPage from '@/app/(auth)/login/page'
import ForgotPasswordPage from '@/app/(auth)/forgot-password/page'
import ResetPasswordPage from '@/app/reset-password/page'
import ActivatePage from '@/app/activate/page'
import SuperAdminLoginPage from '@/app/admin/login/page'
import { InvitationStateView, InviteAcceptView } from '@/app/invite/[token]/InviteViews'
import PatientIntakeForm from '@/app/(public)/patient/start/[token]/PatientIntakeForm'
import { IntakeFrame, IntakeLinkInvalid } from '@/app/(public)/patient/start/[token]/IntakeFrame'
import NotFound from '@/app/not-found'
import { ErrorPreview } from './ClientPreviews'
import { ADMIN_PREVIEWS } from './admin-previews'
import { PageHeader } from '@/components/ui/PageHeader'
import { formatDob, formatPatientAge } from '@/lib/clinical/age'
import { buildOpdReport, opdWindow, type OpdConsultationRow } from '@/features/analytics/opd-analytics'
import { DIAGNOSES, NOW_ISO, PATIENTS, daysAgo, minutesAgo } from './fixtures'

export type PreviewEntry = {
  name: string
  title: string
  group: 'Doctor' | 'Consultation' | 'Admin' | 'Public & auth'
  shell: 'doctor' | 'admin' | 'none'
  activePath: string
  render: () => ReactNode
}

const age = (dob: string) => formatPatientAge({ date_of_birth: dob })
const PRESCRIPTIONS = [
  { id: 'rx-1', name: 'Augmentin 625 Duo Tablet', composition: 'Amoxycillin (500mg) + Clavulanic Acid (125mg)', manufacturer: null, catalogue: 'indian_medicines_csv' as const, dose: '1 tablet', route: 'Oral', frequency: 'Twice daily', duration: '5 days', instructions: 'After food', dose_source: 'clinician' as const },
  { id: 'rx-2', name: 'Ciplox Ear Drops', composition: 'Ciprofloxacin (0.3% w/v)', manufacturer: null, catalogue: 'indian_medicines_csv' as const, dose: '3 drops', route: 'Ear drops', frequency: 'Three times daily', duration: '7 days', instructions: 'Left ear', dose_source: 'clinician' as const },
]

const TRANSCRIPT = serializeTranscriptDocument(
  emptyTranscriptDocument({
    diarizationAvailable: true,
    roleMap: { s1: 'doctor', s2: 'patient' },
    segments: [
      { speakerId: 's1', text: 'Kab se dard ho raha hai kaan mein?', startTimeSeconds: 2, endTimeSeconds: 5 },
      { speakerId: 's2', text: 'Teen din se. Kal raat se left ear se paani bhi aa raha hai.', startTimeSeconds: 6, endTimeSeconds: 11 },
      { speakerId: 's1', text: 'Fever ya sunne mein problem?', startTimeSeconds: 12, endTimeSeconds: 14 },
      { speakerId: 's2', text: 'Halka bukhar tha, aur left side se kam sunai de raha hai.', startTimeSeconds: 15, endTimeSeconds: 20 },
    ],
  }),
)

const WIZARD_PATIENT = {
  id: 'p-1',
  full_name: 'Asha Verma',
  age_label: age('1988-02-14'),
  dob_label: formatDob('1988-02-14'),
  date_of_birth: '1988-02-14',
  gender: 'female',
  phone: '+91 98200 11223',
  email: 'asha.verma@example.test',
  patient_number: 101,
  queue_token: 'A-101',
  chief_complaint: 'Ear pain; Ear discharge; Fever',
  reported_medications: 'Paracetamol 650 mg as needed',
  known_allergies: 'Penicillin (rash)',
}

const SAMPLE_REPORT: SopReport = {
  version: 1,
  chief_complaints: [
    { text: 'Left ear pain for 3 days', source: 'transcript', evidence: 'Teen din se' },
    { text: 'Discharge from the left ear since last night', source: 'transcript', evidence: 'Kal raat se left ear se paani bhi aa raha hai' },
    { text: 'Fever', source: 'intake', evidence: null },
  ],
  past_history: [],
  examination: [{ text: 'Ear: tympanic membrane bulging', source: 'doctor', evidence: null }],
  diagnoses: [{ name: 'Acute suppurative otitis media, left ear', code: 'H66002', status: 'provisional', source: 'doctor', evidence: null }],
  investigations: [],
  procedures: [{ text: 'Aural toilet / suction clearance', source: 'doctor', evidence: null }],
  current_medications: [{ text: 'Paracetamol 650 mg as needed', status: 'continue', source: 'intake', evidence: null }],
  prescriptions: PRESCRIPTIONS,
  no_medication: false,
  advice: [{ text: 'Keep the ear dry; no water entry', source: 'doctor', evidence: null }],
  follow_up: { text: 'Review after 5 days', source: 'doctor', evidence: null },
  red_flags: [{ text: 'Seek care urgently for severe ear pain or swelling behind the ear', source: 'doctor', evidence: null }],
  draft: { status: 'ai', model: 'preview', at: NOW_ISO },
  safety_overrides: [],
  consultant_summary: {
    text: 'A 38 y female patient presented with left ear pain for 3 days, discharge from the left ear since last night and fever. On examination the left tympanic membrane was bulging. Diagnosed with acute suppurative otitis media of the left ear (provisional) and treated with Augmentin 625 Duo twice daily for 5 days and Ciplox ear drops; aural toilet was done. Advised to keep the ear dry, with review after 5 days.',
    source: 'ai',
    basis: 'preview',
    generated_at: NOW_ISO,
    model: 'preview',
  },
}

const SIGNED_META: SopDocumentMeta = {
  clinicName: 'Sunrise ENT Clinic',
  department: 'Sunrise ENT Clinic · OPD',
  doctorName: 'Meera Kapoor',
  registrationNumber: 'MMC 2014/05/1234',
  signed: true,
  signedAt: minutesAgo(5),
  encounterAt: minutesAgo(35),
  queueToken: 'A-101',
  patient: { name: 'Asha Verma', ageLabel: age('1988-02-14'), gender: 'female', patientId: '#101', phone: '+91 98200 11223', allergies: 'Penicillin (rash)' },
}

const WIZARD_DOCTOR = { userId: 'u', name: 'Meera Kapoor' }

const OPD_CASES = [
  { dx: DIAGNOSES[0], complaint: 'Ear pain; Ear discharge' },
  { dx: DIAGNOSES[1], complaint: 'Blocked nose; Headache' },
  { dx: DIAGNOSES[2], complaint: 'Sore throat; Pain while swallowing' },
  { dx: { name: 'Allergic rhinitis, unspecified', code: 'J304' }, complaint: 'Sneezing; Blocked nose' },
  { dx: { name: 'Impacted cerumen', code: 'H612' }, complaint: 'Blocked ear; Reduced hearing' },
  { dx: DIAGNOSES[4], complaint: 'Reduced hearing; Ringing in ears' },
  { dx: DIAGNOSES[3], complaint: 'Hoarse voice' },
]

/** Two weeks of a fictional ENT OPD: morning and evening sessions (IST), closed on Sundays, seeded so it is stable. */
function opdReportFixture() {
  const now = new Date(NOW_ISO)
  let seed = 11
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const sessions = [570, 630, 690, 750, 1050, 1110, 1170] // minutes after IST midnight: 9:30 AM – 8:30 PM
  const registered = new Map<string, string>()
  const rows: OpdConsultationRow[] = []
  for (let dayStart = Date.parse(opdWindow('week', now).previousStart); dayStart < now.getTime(); dayStart += 86_400_000) {
    const weekday = new Date(dayStart + 330 * 60_000).getUTCDay()
    if (weekday === 0) continue
    const visits = 6 + Math.round(rand() * 6) + (weekday === 1 || weekday === 6 ? 4 : 0)
    for (let v = 0; v < visits; v++) {
      const at = dayStart + (sessions[Math.floor(rand() * sessions.length)] + Math.floor(rand() * 60)) * 60_000
      if (at > now.getTime()) continue
      const patientId = `p-${Math.floor(rand() * 300)}`
      // A patient's first visit decides whether they were newly registered for it.
      if (!registered.has(patientId)) registered.set(patientId, new Date(rand() < 0.35 ? at - 15 * 60_000 : at - 400 * 86_400_000).toISOString())
      const c = OPD_CASES[Math.floor(rand() ** 1.5 * OPD_CASES.length)]
      const coded = rand() < 0.9
      rows.push({
        patient_id: patientId,
        status: (now.getTime() - at < 4 * 3_600_000 && rand() < 0.6) || rand() < 0.03 ? 'CLINICAL_ENTRY' : 'COMPLETED',
        consultation_date: new Date(at).toISOString(),
        diagnosis_name: coded ? c.dx.name : null,
        diagnosis_code: coded ? c.dx.code : null,
        chief_complaint: c.complaint,
        patients: { created_at: registered.get(patientId), erased_at: null },
      })
    }
  }
  return buildOpdReport({ period: 'week', rows, now })
}

export const PREVIEWS: PreviewEntry[] = [
  {
    name: 'dashboard',
    title: 'Dashboard',
    group: 'Doctor',
    shell: 'doctor',
    activePath: '/dashboard',
    render: () => (
      <DashboardView
        doctorName="Meera Kapoor"
        clinicName="Sunrise ENT Clinic"
        now={NOW_ISO}
        error={null}
        stats={{ totalPatients: 1284, today: 9, week: 57, pending: 4 }}
        queue={PATIENTS.map((p, i) => ({
          id: p.id,
          queue_token: p.token,
          full_name: p.name,
          chief_complaint: p.complaint,
          age_label: age(p.dob),
          gender: p.gender,
          created_at: minutesAgo(180 - i * 25),
          visit:
            i === 0
              ? { state: 'seen' as const, consultationId: 'c-1', status: 'COMPLETED' }
              : i === 1
                ? { state: 'in_progress' as const, consultationId: 'c-2', status: 'CLINICAL_ENTRY' }
                : { state: 'waiting' as const },
        }))}
        recent={PATIENTS.map((p, i) => ({
          id: `c-${i + 1}`,
          patient_id: p.id,
          status: ['COMPLETED', 'CLINICAL_ENTRY', 'PROCESSING', 'COMPLETED', 'AI_REVIEW'][i],
          chief_complaint: p.complaint,
          diagnosis_name: i % 2 === 0 ? DIAGNOSES[i].name : null,
          diagnosis_code: i % 2 === 0 ? DIAGNOSES[i].code : null,
          consultation_date: daysAgo(i * 0.4),
          patient_name: p.name,
        }))}
      />
    ),
  },
  {
    name: 'dashboard-empty',
    title: 'Dashboard — empty clinic',
    group: 'Doctor',
    shell: 'doctor',
    activePath: '/dashboard',
    render: () => <DashboardView doctorName="Meera Kapoor" clinicName="Sunrise ENT Clinic" now={NOW_ISO} error={null} stats={{ totalPatients: 0, today: 0, week: 0, pending: 0 }} queue={[]} recent={[]} />,
  },
  {
    name: 'analytics',
    title: 'OPD analytics',
    group: 'Doctor',
    shell: 'doctor',
    activePath: '/dashboard',
    render: () => <AnalyticsView period="week" clinicName="Sunrise ENT Clinic" limited={false} error={null} report={opdReportFixture()} />,
  },
  {
    name: 'patients',
    title: 'Patients list',
    group: 'Doctor',
    shell: 'doctor',
    activePath: '/patients',
    render: () => (
      <PatientsView
        q=""
        page={1}
        pageSize={25}
        total={1284}
        error={null}
        patients={PATIENTS.map((p, i) => ({
          id: p.id,
          full_name: p.name,
          patient_number: 101 + i,
          age_label: age(p.dob),
          gender: p.gender,
          phone: p.phone,
          chief_complaint: p.complaint,
          created_at: daysAgo(i * 3),
        }))}
      />
    ),
  },
  {
    name: 'patient-chart',
    title: 'Patient — complete report',
    group: 'Doctor',
    shell: 'doctor',
    activePath: '/patients',
    render: () => (
      <ReportView
        report={SAMPLE_REPORT}
        meta={SIGNED_META}
        reportText="OPD CONSULTATION REPORT"
        patient={{ id: 'p-1', phone: '+91 98200 11223', email: 'asha.verma@example.test' }}
        media={[]}
        visits={[
          { id: 'c-1', date: minutesAgo(35), diagnosis: 'Acute suppurative otitis media, left ear', signed: true, current: true, summary: SAMPLE_REPORT.consultant_summary?.text },
          {
            id: 'c-9',
            date: daysAgo(120),
            diagnosis: 'Otitis externa',
            signed: true,
            current: false,
            summary: 'A 38 y female patient presented with itching and pain in the right ear for a week after swimming. The external canal was oedematous. Diagnosed with otitis externa (final) and treated with ciprofloxacin ear drops for 7 days; advised to keep the ear dry.',
          },
        ]}
        backHref="/patients"
        backLabel="All patients"
      />
    ),
  },
  {
    name: 'patient-new',
    title: 'Register patient',
    group: 'Doctor',
    shell: 'doctor',
    activePath: '/patients',
    render: () => (
      <div className="page-narrow">
        <PageHeader breadcrumbs={[{ label: 'Patients', href: '/patients' }, { label: 'Register patient' }]} title="Register a patient" description="For walk-ins. Patients can also self-register with your clinic's intake link." />
        <NewPatientForm doctorId="d" clinicId="c" />
      </div>
    ),
  },
  {
    name: 'consultations',
    title: 'Consultations list',
    group: 'Doctor',
    shell: 'doctor',
    activePath: '/consultations',
    render: () => (
      <ConsultationsView
        filter="all"
        page={1}
        pageSize={25}
        total={57}
        error={null}
        rows={PATIENTS.map((p, i) => ({
          id: `c-${i}`,
          patient_id: p.id,
          patient_name: p.name,
          status: ['COMPLETED', 'CLINICAL_ENTRY', 'PROCESSING', 'TRANSCRIPTION_FAILED', 'AI_REVIEW'][i],
          chief_complaint: p.complaint,
          diagnosis_name: i % 2 === 0 ? DIAGNOSES[i].name : null,
          diagnosis_code: i % 2 === 0 ? DIAGNOSES[i].code : null,
          consultation_date: daysAgo(i * 0.7),
        }))}
      />
    ),
  },
  {
    name: 'intake-links',
    title: 'Intake links',
    group: 'Doctor',
    shell: 'doctor',
    activePath: '/intake-links',
    render: () => (
      <IntakeLinksView
        now={NOW_ISO}
        links={[
          { id: 'l1', token: '7f3a9c2e41b84d0f9a6e5c1d2b3a4f5e', is_active: true, expires_at: daysAgo(-24), created_at: daysAgo(6) },
          { id: 'l2', token: 'a1b2c3d4e5f60718293a4b5c6d7e8f90', is_active: true, expires_at: daysAgo(2), created_at: daysAgo(32) },
          { id: 'l3', token: '0f9e8d7c6b5a49382716a5b4c3d2e1f0', is_active: false, expires_at: daysAgo(-10), created_at: daysAgo(20) },
        ]}
      />
    ),
  },
  {
    name: 'settings',
    title: 'Settings',
    group: 'Doctor',
    shell: 'doctor',
    activePath: '/settings',
    render: () => (
      <SettingsView
        userId="u"
        fullName="Dr. Meera Kapoor"
        email="meera.kapoor@example.test"
        currentClinicId="c1"
        clinics={[
          { clinicId: 'c1', name: 'Sunrise ENT Clinic', role: 'doctor' },
          { clinicId: 'c2', name: 'Lakeside Hearing Centre', role: 'admin' },
        ]}
      />
    ),
  },
  {
    name: 'consultation-new',
    title: 'New consultation — find patient',
    group: 'Consultation',
    shell: 'doctor',
    activePath: '/consultations',
    render: () => <ConsultationWizard doctor={WIZARD_DOCTOR} clinicName="Sunrise ENT Clinic" patient={null} media={[]} consentTypes={[]} />,
  },
  {
    name: 'consultation-new-intake',
    title: 'New consultation — from check-in',
    group: 'Consultation',
    shell: 'doctor',
    activePath: '/consultations',
    render: () => <ConsultationWizard doctor={WIZARD_DOCTOR} clinicName="Sunrise ENT Clinic" patient={WIZARD_PATIENT} media={[]} consentTypes={[]} />,
  },
  {
    name: 'consultation-record',
    title: 'Consultation — record (walk-in)',
    group: 'Consultation',
    shell: 'doctor',
    activePath: '/consultations',
    render: () => (
      <ConsultationWizard
        doctor={WIZARD_DOCTOR}
        clinicName="Sunrise ENT Clinic"
        patient={WIZARD_PATIENT}
        media={[]}
        consentTypes={[]}
        consultation={{ id: 'c-2', status: 'CREATED', transcript_text: null, report: null, consultation_date: minutesAgo(5) }}
      />
    ),
  },
  {
    name: 'consultation-report',
    title: 'Consultation — report',
    group: 'Consultation',
    shell: 'doctor',
    activePath: '/consultations',
    render: () => (
      <ConsultationWizard
        doctor={WIZARD_DOCTOR}
        clinicName="Sunrise ENT Clinic"
        patient={WIZARD_PATIENT}
        media={[]}
        consentTypes={['PATIENT_DATA_COLLECTION', 'CLINICAL_DOCUMENTATION', 'CONSULTATION_RECORDING']}
        consultation={{
          id: 'c-2',
          status: 'CLINICAL_ENTRY',
          transcript_text: TRANSCRIPT,
          report: { ...SAMPLE_REPORT, follow_up: null, diagnoses: [] },
          consultation_date: minutesAgo(35),
        }}
      />
    ),
  },
  {
    name: 'consultation-safety',
    title: 'Consultation — medication safety alerts',
    group: 'Consultation',
    shell: 'doctor',
    activePath: '/consultations',
    render: () => <MedicationSafetyPreview />,
  },
  {
    name: 'consultation-signed',
    title: 'Consultation — signed report',
    group: 'Consultation',
    shell: 'doctor',
    activePath: '/consultations',
    render: () => (
      <ReportView
        report={SAMPLE_REPORT}
        meta={SIGNED_META}
        reportText="OPD CONSULTATION REPORT"
        patient={{ id: 'p-1', phone: '+91 98200 11223', email: 'asha.verma@example.test' }}
        media={[]}
        visits={[{ id: 'c-1', date: minutesAgo(35), diagnosis: 'Acute suppurative otitis media, left ear', signed: true, current: true }]}
        backHref="/consultations"
        backLabel="All consultations"
      />
    ),
  },
  { name: 'privacy', title: 'Privacy notice', group: 'Doctor', shell: 'doctor', activePath: '/privacy', render: () => <PrivacyPage /> },
  { name: 'loading', title: 'Loading skeleton', group: 'Doctor', shell: 'doctor', activePath: '/dashboard', render: () => <DoctorLoading /> },
  { name: 'login', title: 'Doctor sign-in', group: 'Public & auth', shell: 'none', activePath: '/login', render: () => <LoginPage /> },
  { name: 'admin-login', title: 'Admin sign-in', group: 'Public & auth', shell: 'none', activePath: '/admin/login', render: () => <SuperAdminLoginPage /> },
  { name: 'forgot-password', title: 'Forgot password', group: 'Public & auth', shell: 'none', activePath: '/forgot-password', render: () => <ForgotPasswordPage /> },
  { name: 'reset-password', title: 'Reset password', group: 'Public & auth', shell: 'none', activePath: '/reset-password', render: () => <ResetPasswordPage /> },
  { name: 'activate', title: 'Activate account', group: 'Public & auth', shell: 'none', activePath: '/activate', render: () => <ActivatePage /> },
  {
    name: 'invite',
    title: 'Accept invitation',
    group: 'Public & auth',
    shell: 'none',
    activePath: '/invite',
    render: () => (
      <InviteAcceptView token="preview" email="priya.sharma@example.test" role="doctor" clinicName="Sunrise ENT Clinic" expiresAt={daysAgo(-6)} existingAccount={false} />
    ),
  },
  { name: 'invite-invalid', title: 'Invitation invalid', group: 'Public & auth', shell: 'none', activePath: '/invite', render: () => <InvitationStateView state="invalid" /> },
  {
    name: 'intake',
    title: 'Patient self check-in',
    group: 'Public & auth',
    shell: 'none',
    activePath: '/patient',
    render: () => (
      <IntakeFrame clinicName="Sunrise ENT Clinic">
        <PatientIntakeForm token="preview" clinicName="Sunrise ENT Clinic" />
      </IntakeFrame>
    ),
  },
  { name: 'intake-invalid', title: 'Intake link invalid', group: 'Public & auth', shell: 'none', activePath: '/patient', render: () => <IntakeLinkInvalid /> },
  { name: 'not-found', title: '404', group: 'Public & auth', shell: 'none', activePath: '/', render: () => <NotFound /> },
  { name: 'error', title: 'Error', group: 'Public & auth', shell: 'none', activePath: '/', render: () => <ErrorPreview /> },
  ...ADMIN_PREVIEWS,
]
