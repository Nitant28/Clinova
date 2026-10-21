import type { ReactNode } from 'react'
import { DashboardView } from '@/app/(doctor)/dashboard/DashboardView'
import { PatientsView } from '@/app/(doctor)/patients/PatientsView'
import { PatientChartView } from '@/app/(doctor)/patients/[id]/PatientChartView'
import { ConsultationsView } from '@/app/(doctor)/consultations/ConsultationsView'
import { RecordsView } from '@/app/(doctor)/clinical-records/RecordsView'
import { ReportsView } from '@/app/(doctor)/reports/ReportsView'
import { MediaView } from '@/app/(doctor)/media/MediaView'
import { IntakeLinksView } from '@/app/(doctor)/intake-links/IntakeLinksView'
import { SettingsView } from '@/app/(doctor)/settings/SettingsView'
import PrivacyPage from '@/app/(doctor)/privacy/page'
import DoctorLoading from '@/app/(doctor)/loading'
import NewPatientForm from '@/features/patients/components/NewPatientForm'
import ConsultationWizard from '@/features/encounters/components/ConsultationWizard'
import ConsultationWorkspace from '@/features/encounters/components/ConsultationWorkspace'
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

const WORKSPACE_PATIENT = {
  id: 'p-1',
  full_name: 'Asha Verma',
  patient_number: 101,
  date_of_birth: '1988-02-14',
  gender: 'female',
  phone: '+91 98200 11223',
  emergency_contact: 'Rahul Verma · +91 98200 44556',
  chief_complaint: 'Left ear pain for three days with discharge since last night',
  prior_treatment: 'Paracetamol at home',
  reported_medications: 'None',
  known_allergies: 'Penicillin (rash)',
}

function workspaceConsultation(signed: boolean) {
  return {
    id: signed ? 'c-1' : 'c-2',
    clinic_id: 'clinic',
    patient_id: 'p-1',
    status: (signed ? 'COMPLETED' : 'CLINICAL_ENTRY') as 'COMPLETED' | 'CLINICAL_ENTRY',
    region: 'ear' as const,
    chief_complaint: 'Left ear pain',
    examination_text: 'Left TM bulging and congested, no perforation. Right ear normal.',
    diagnosis_code: 'H6690',
    diagnosis_name: 'Acute otitis media',
    diagnosis_source: 'catalogue',
    diagnosis_status: 'working' as const,
    current_medications: JSON.stringify(PRESCRIPTIONS),
    clinical_notes:
      'Left ear pain x3 days with discharge since last night, low-grade fever. O/E left TM bulging, congested.\nPlan: oral antibiotic, ear drops, review in 5 days or earlier if worse.',
    transcript_text: signed ? null : TRANSCRIPT,
    consultation_date: minutesAgo(35),
    finalized_at: signed ? minutesAgo(5) : null,
  }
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
    title: 'Patient chart',
    group: 'Doctor',
    shell: 'doctor',
    activePath: '/patients',
    render: () => (
      <PatientChartView
        patient={{
          id: 'p-1',
          full_name: 'Asha Verma',
          patient_number: 101,
          age_label: age('1988-02-14'),
          dob_label: formatDob('1988-02-14'),
          gender: 'female',
          phone: '+91 98200 11223',
          email: 'asha.verma@example.test',
          preferred_language: 'hi',
          address: null,
          emergency_contact: 'Rahul Verma (husband) · +91 98200 44556',
          chief_complaint: 'Left ear pain for three days with discharge since last night',
          symptoms_description: 'Pain worse at night; slight blocked feeling.',
          symptom_duration: '3 days ago',
          symptom_severity: 'Moderate',
          known_allergies: 'Penicillin (rash)',
          reported_medications: 'Paracetamol 650 mg as needed',
          prior_treatment: 'Warm compress',
          created_at: daysAgo(30),
        }}
        consultations={[
          { id: 'c-1', consultation_date: daysAgo(0.1), chief_complaint: 'Left ear pain', diagnosis_name: 'Acute otitis media', diagnosis_code: 'H6690', status: 'COMPLETED', medications: ['Augmentin 625 Duo Tablet 1 tablet', 'Ciplox Ear Drops 3 drops'] },
          { id: 'c-2', consultation_date: daysAgo(30), chief_complaint: 'Blocked nose', diagnosis_name: null, diagnosis_code: null, status: 'CLINICAL_ENTRY', medications: [] },
        ]}
        consents={[
          { id: 'cs-1', consent_type: 'PATIENT_DATA_COLLECTION', status: 'active', granted_at: daysAgo(30), method: 'patient_portal_link' },
          { id: 'cs-2', consent_type: 'CONSULTATION_RECORDING', status: 'active', granted_at: daysAgo(0.1), method: 'doctor_mediated' },
          { id: 'cs-3', consent_type: 'AI_PROCESSING', status: 'withdrawn', granted_at: daysAgo(20), method: 'doctor_mediated' },
        ]}
        media={[]}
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
    name: 'records',
    title: 'Clinical records',
    group: 'Doctor',
    shell: 'doctor',
    activePath: '/clinical-records',
    render: () => (
      <RecordsView
        q=""
        error={null}
        limited={false}
        records={PATIENTS.slice(0, 4).map((p, i) => ({
          id: `c-${i}`,
          consultation_date: daysAgo(i * 2),
          finalized_at: daysAgo(i * 2 - 0.01),
          diagnosis_name: DIAGNOSES[i].name,
          diagnosis_code: DIAGNOSES[i].code,
          diagnosis_status: i % 2 ? 'working' : 'confirmed',
          note_excerpt: 'Ear pain left for three days with scanty discharge since last night · No fever reported',
          patient_name: p.name,
          patient_meta: `${age(p.dob)} · ${p.gender === 'female' ? 'Female' : 'Male'}`,
          patient_number: 101 + i,
        }))}
      />
    ),
  },
  {
    name: 'reports',
    title: 'Reports',
    group: 'Doctor',
    shell: 'doctor',
    activePath: '/reports',
    render: () => (
      <ReportsView
        q=""
        error={null}
        selectedId="c-0"
        items={PATIENTS.slice(0, 4).map((p, i) => ({ id: `c-${i}`, patient_name: p.name, patient_number: 101 + i, diagnosis_name: DIAGNOSES[i].name, chief_complaint: p.complaint, consultation_date: daysAgo(i * 2) }))}
        report={{
          clinicName: 'Sunrise ENT Clinic',
          doctorName: 'Meera Kapoor',
          signed: true,
          signedAt: daysAgo(0.05),
          consultationDate: daysAgo(0.1),
          queueToken: 'A-101',
          patient: { name: 'Asha Verma', ageLabel: age('1988-02-14'), dobLabel: formatDob('1988-02-14'), gender: 'female', phone: '+91 98200 11223', allergies: 'Penicillin (rash)' },
          complaint: 'Left ear pain for three days with discharge since last night',
          examination: 'Left TM bulging and congested. Right ear normal. No mastoid tenderness.',
          diagnosis: { name: 'Acute otitis media', code: 'H6690', status: 'confirmed' },
          prescriptions: PRESCRIPTIONS,
          note: 'ENT CONSULTATION NOTE\nClinician: Dr. Meera Kapoor\n\nHISTORY\n1. Ear Pain — Left Ear, <1 week\n2. Ear Discharge — Scanty\n\nFOLLOW-UP HISTORY (doctor-recorded)\n- Has there been any fever? No fever.\n\nPLAN\nReview in 5 days.',
        }}
      />
    ),
  },
  {
    name: 'media',
    title: 'Media vault',
    group: 'Doctor',
    shell: 'doctor',
    activePath: '/media',
    render: () => (
      <MediaView
        tab="all"
        error={null}
        limited={false}
        rows={PATIENTS.flatMap((p, i) => [
          { id: `m-${i}-a`, file_name: `otoscopy-left-${i + 1}.jpg`, mime_type: 'video/mp4', file_size: 4_200_000, source: 'doctor', created_at: daysAgo(i), patient_id: p.id, patient_name: p.name, patient_number: 101 + i },
          { id: `m-${i}-b`, file_name: `previous-prescription-${i + 1}.pdf`, mime_type: 'application/pdf', file_size: 320_000, source: 'patient_intake', created_at: daysAgo(i + 1), patient_id: p.id, patient_name: p.name, patient_number: 101 + i },
        ])}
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
    title: 'New consultation — walk-in',
    group: 'Consultation',
    shell: 'doctor',
    activePath: '/consultations',
    render: () => <ConsultationWizard doctorId="u" doctorName="Meera Kapoor" clinicId="clinic" />,
  },
  {
    name: 'consultation-new-intake',
    title: 'New consultation — from intake',
    group: 'Consultation',
    shell: 'doctor',
    activePath: '/consultations',
    render: () => (
      <ConsultationWizard
        doctorId="u"
        doctorName="Meera Kapoor"
        clinicId="clinic"
        prefillPatient={{
          id: 'p-1',
          full_name: 'Asha Verma',
          date_of_birth: '1988-02-14',
          gender: 'female',
          phone: '+91 98200 11223',
          chief_complaint: PATIENTS[0].complaint,
          known_allergies: 'Penicillin (rash)',
        }}
      />
    ),
  },
  {
    name: 'consultation-workspace',
    title: 'Consultation workspace — draft',
    group: 'Consultation',
    shell: 'doctor',
    activePath: '/consultations',
    render: () => (
      <ConsultationWorkspace
        consultation={workspaceConsultation(false)}
        patient={WORKSPACE_PATIENT}
        media={[]}
        pastConsultations={[
          { id: 'c-9', consultation_date: daysAgo(120), diagnosis_name: 'Otitis externa', diagnosis_code: 'H6090', status: 'COMPLETED' },
          { id: 'c-8', consultation_date: daysAgo(400), diagnosis_name: 'Acute pharyngitis, unspecified', diagnosis_code: 'J029', status: 'COMPLETED' },
        ]}
        doctorName="Meera Kapoor"
        clinicName="Sunrise ENT Clinic"
        queueToken="A-101"
      />
    ),
  },
  {
    name: 'consultation-signed',
    title: 'Consultation workspace — signed',
    group: 'Consultation',
    shell: 'doctor',
    activePath: '/consultations',
    render: () => (
      <ConsultationWorkspace
        consultation={workspaceConsultation(true)}
        patient={WORKSPACE_PATIENT}
        media={[]}
        pastConsultations={[]}
        doctorName="Meera Kapoor"
        clinicName="Sunrise ENT Clinic"
        queueToken="A-101"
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
