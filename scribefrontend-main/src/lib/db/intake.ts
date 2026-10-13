import { createServiceClient } from '@/lib/db/supabase/service'
import { PatientIntakeLink, Clinic, Patient, Consent } from '@/types/database'
import crypto from 'crypto'

export function generateIntakeToken(): string {
  return crypto.randomBytes(16).toString('hex')
}

export async function resolveIntakeToken(token: string): Promise<{
  intakeLink: PatientIntakeLink
  clinic: Clinic
} | null> {
  let supabase
  try {
    supabase = createServiceClient()
  } catch {
    return null
  }

  const { data: link, error: linkError } = await supabase
    .from('patient_intake_links')
    .select('*')
    .eq('token', token)
    .eq('is_active', true)
    .maybeSingle()

  if (linkError || !link) {
    return null
  }

  if (link.expires_at && new Date(link.expires_at) < new Date()) {
    return null
  }

  const { data: clinic, error: clinicError } = await supabase
    .from('clinics')
    .select('*')
    .eq('id', link.clinic_id)
    .maybeSingle()

  if (clinicError || !clinic || clinic.status !== 'active') {
    return null
  }

  return {
    intakeLink: link as PatientIntakeLink,
    clinic: clinic as Clinic,
  }
}

export function formatQueueToken(patientNumber: number): string {
  const num = Math.abs(patientNumber) % 1000
  return `A-${String(num || 1).padStart(3, '0')}`
}

export type PatientIntakePayload = {
  token: string
  fullName: string
  age?: number
  dateOfBirth?: string
  gender?: 'male' | 'female' | 'other'
  phone?: string
  email?: string
  address?: string
  emergencyContact?: string
  chiefComplaint: string
  symptomsDescription?: string
  symptomDuration?: string
  symptomSeverity?: string
  priorTreatment?: string
  currentMedications?: string
  knownAllergies?: string
  preferredLanguage?: string
  dataCollectionConsentGranted: boolean
  stagingIds?: string[]
}

export async function submitPatientIntake(payload: PatientIntakePayload): Promise<{
  patient: Patient
  patientNumber: number
  queueToken: string
  consent: Consent
}> {
  const resolved = await resolveIntakeToken(payload.token)
  if (!resolved) {
    throw new Error('Invalid, inactive, or expired intake link token')
  }

  if (!payload.dataCollectionConsentGranted) {
    throw new Error('Patient data collection consent is required to complete registration')
  }

  const clinicId = resolved.clinic.id
  const doctorId = resolved.intakeLink.doctor_id || null

  const supabase = createServiceClient()

  // 1. Duplicate check by phone number within the same clinic
  if (payload.phone && payload.phone.trim()) {
    const cleanPhone = payload.phone.trim()
    const { data: existingPatient } = await supabase
      .from('patients')
      .select('id, full_name, phone')
      .eq('clinic_id', clinicId)
      .eq('phone', cleanPhone)
      .is('erased_at', null)
      .maybeSingle()

    if (existingPatient) {
      const err = new Error(`A patient with phone ${cleanPhone} is already registered (${existingPatient.full_name}). Please confirm with reception.`)
      ;(err as any).statusCode = 409
      throw err
    }
  }

  // 2. Sequential daily queue token generation
  const { data: highestPatient } = await supabase
    .from('patients')
    .select('patient_number')
    .eq('clinic_id', clinicId)
    .order('patient_number', { ascending: false })
    .limit(1)
    .maybeSingle()

  const nextPatientNumber = ((highestPatient?.patient_number ?? 100) as number) + 1
  const queueToken = formatQueueToken(nextPatientNumber)

  // Append extra details into symptoms_description
  const extraDetails: string[] = []
  if (payload.symptomsDescription) extraDetails.push(`Description: ${payload.symptomsDescription}`)
  if (payload.priorTreatment) extraDetails.push(`Prior Treatment: ${payload.priorTreatment}`)
  if (payload.currentMedications) extraDetails.push(`Current Medications: ${payload.currentMedications}`)
  if (payload.knownAllergies) extraDetails.push(`Known Allergies: ${payload.knownAllergies}`)
  if (payload.address) extraDetails.push(`Address: ${payload.address}`)
  if (payload.emergencyContact) extraDetails.push(`Emergency Contact: ${payload.emergencyContact}`)
  const fullSymptomsDesc = extraDetails.join('\n') || payload.symptomsDescription || null

  // 3. Insert real patient into PostgreSQL patients table
  const { data: newPatient, error: patientError } = await supabase
    .from('patients')
    .insert({
      clinic_id: clinicId,
      doctor_id: doctorId,
      patient_number: nextPatientNumber,
      full_name: payload.fullName.trim(),
      age: payload.age || null,
      date_of_birth: payload.dateOfBirth || null,
      gender: payload.gender || null,
      phone: payload.phone?.trim() || null,
      email: payload.email?.trim() || null,
      chief_complaint: payload.chiefComplaint.trim(),
      symptoms_description: fullSymptomsDesc,
      symptom_duration: payload.symptomDuration || null,
      symptom_severity: payload.symptomSeverity || null,
      preferred_language: payload.preferredLanguage || 'en',
    })
    .select()
    .single()

  if (patientError || !newPatient) {
    throw new Error(`Failed to create patient record: ${patientError?.message || 'Database error'}`)
  }

  // 4. Record consent in consents table
  const consentRows = [
    {
      patient_id: newPatient.id,
      doctor_id: doctorId,
      clinic_id: clinicId,
      consent_type: 'PATIENT_DATA_COLLECTION',
      purpose: 'clinical_documentation',
      notice_version: 'v1.0-intake',
      status: 'active',
      method: 'patient_portal_link',
      scope: {
        intake_token: payload.token,
        granted_at: new Date().toISOString(),
      },
    },
    {
      patient_id: newPatient.id,
      doctor_id: doctorId,
      clinic_id: clinicId,
      consent_type: 'AI_PROCESSING',
      purpose: 'ai_processing',
      notice_version: 'v1.0-intake',
      status: 'active',
      method: 'patient_portal_link',
      scope: {
        intake_token: payload.token,
        granted_at: new Date().toISOString(),
      },
    },
    {
      patient_id: newPatient.id,
      doctor_id: doctorId,
      clinic_id: clinicId,
      consent_type: 'CROSS_BORDER_AI',
      purpose: 'cross_border_ai',
      notice_version: 'v1.0-intake',
      status: 'active',
      method: 'patient_portal_link',
      scope: {
        intake_token: payload.token,
        granted_at: new Date().toISOString(),
      },
    },
  ]
  const { data: newConsents, error: consentError } = await supabase
    .from('consents')
    .insert(consentRows)
    .select()

  if (consentError || !newConsents) {
    console.error('Consent recording error:', consentError)
  }

  const primaryConsent = newConsents?.[0] as Consent | undefined

  if (payload.stagingIds?.length) {
    const { claimStagedMedia } = await import('@/lib/media/pipeline')
    await claimStagedMedia({
      token: payload.token,
      patientId: newPatient.id,
      clinicId,
      stagingIds: payload.stagingIds,
    })
  }

  return {
    patient: newPatient as Patient,
    patientNumber: nextPatientNumber,
    queueToken,
    consent: primaryConsent || ({ id: 'consent-' + newPatient.id } as Consent),
  }
}
