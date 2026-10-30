import type { SupabaseClient } from '@supabase/supabase-js'
import { formatDob, formatPatientAge } from '@/lib/clinical/age'
import { formatQueueToken } from '@/lib/db/intake'
import type { ClinicalMediaItem } from '@/features/documents/components/MediaGallery'
import type { ConsentType } from '@/types/database'

export type WizardPatient = {
  id: string
  full_name: string
  age_label: string | null
  dob_label: string | null
  date_of_birth: string | null
  gender: string | null
  phone: string | null
  email: string | null
  patient_number: number | null
  queue_token: string | null
  /** Check-in answer to "I am suffering from". */
  chief_complaint: string | null
  reported_medications: string | null
  known_allergies: string | null
}

export type PatientContext = { patient: WizardPatient; media: ClinicalMediaItem[]; consentTypes: ConsentType[] }

/** Patient, all their photos/documents and active consents for a consultation screen: one parallel, clinic-scoped round-trip. */
export async function loadPatientContext(supabase: SupabaseClient, clinicId: string, patientId: string): Promise<PatientContext | null> {
  const [{ data: p }, { data: media }, { data: consents }] = await Promise.all([
    supabase
      .from('patients')
      .select('id, full_name, age, date_of_birth, gender, phone, email, patient_number, chief_complaint, reported_medications, known_allergies')
      .eq('id', patientId)
      .eq('clinic_id', clinicId)
      .is('erased_at', null)
      .maybeSingle(),
    supabase
      .from('patient_media')
      .select('id, file_name, mime_type, document_type, source, created_at')
      .eq('patient_id', patientId)
      .eq('clinic_id', clinicId)
      .order('created_at', { ascending: false }),
    supabase.from('consents').select('consent_type').eq('patient_id', patientId).eq('clinic_id', clinicId).eq('status', 'active'),
  ])
  if (!p) return null
  return {
    patient: {
      id: p.id,
      full_name: p.full_name || 'Unnamed patient',
      age_label: formatPatientAge(p),
      dob_label: formatDob(p.date_of_birth),
      date_of_birth: p.date_of_birth ?? null,
      gender: p.gender ?? null,
      phone: p.phone ?? null,
      email: p.email ?? null,
      patient_number: p.patient_number ?? null,
      queue_token: p.patient_number ? formatQueueToken(p.patient_number) : null,
      chief_complaint: p.chief_complaint ?? null,
      reported_medications: p.reported_medications ?? null,
      known_allergies: p.known_allergies ?? null,
    },
    media: media ?? [],
    consentTypes: Array.from(new Set((consents ?? []).map((c) => c.consent_type as ConsentType))),
  }
}

export async function loadRegistrationNumber(supabase: SupabaseClient, userId: string): Promise<string | null> {
  const { data } = await supabase.from('profiles').select('registration_number').eq('id', userId).maybeSingle()
  return (data?.registration_number as string | null | undefined) ?? null
}

export const encounterLabel = (iso: string | null | undefined) =>
  new Date(iso || Date.now()).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })
