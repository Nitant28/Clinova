import { createServiceClient } from '@/lib/db/supabase/service'
import type { PatientIntakeLink, Clinic, Patient, Consent, ConsentPurpose, ConsentType } from '@/types/database'
import { validateDateOfBirth } from '@/lib/clinical/age'
import { isLocale } from '@/lib/i18n/locales'
import { insertPatientWithNumber } from '@/lib/db/patient-number'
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

export class IntakeError extends Error {
  constructor(message: string, readonly statusCode: number) {
    super(message)
  }
}

export type PatientIntakePayload = {
  token: string
  fullName: string
  dateOfBirth: string
  gender?: 'male' | 'female' | 'other'
  phone?: string
  email?: string
  address?: string
  emergencyContact?: string
  chiefComplaint: string
  symptomsDescription?: string
  symptomDuration?: string
  symptomSeverity?: 'Mild' | 'Moderate' | 'Severe'
  priorTreatment?: string
  currentMedications?: string
  knownAllergies?: string
  preferredLanguage?: string
  dataCollectionConsentGranted: boolean
  stagingIds?: string[]
}

const TEXT_LIMIT = 2000
const PHONE = /^\+?[0-9][0-9\s-]{6,18}[0-9]$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const GENDERS = ['male', 'female', 'other'] as const
const SEVERITIES = ['Mild', 'Moderate', 'Severe'] as const

function optionalText(value: unknown, field: string, max = TEXT_LIMIT): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') throw new IntakeError(`${field} must be text`, 400)
  const trimmed = value.trim()
  if (!trimmed) return undefined
  if (trimmed.length > max) throw new IntakeError(`${field} is too long (max ${max} characters)`, 400)
  return trimmed
}

/** Runtime validation of the public intake body. Never trust the browser form. */
export function parseIntakePayload(body: unknown, now = new Date()): PatientIntakePayload {
  if (!body || typeof body !== 'object') throw new IntakeError('Invalid request body', 400)
  const b = body as Record<string, unknown>

  const token = typeof b.token === 'string' ? b.token.trim() : ''
  if (!token) throw new IntakeError('Intake link token is required', 400)

  const fullName = optionalText(b.fullName, 'Full name', 120)
  if (!fullName) throw new IntakeError('Full name is required', 400)

  const dob = validateDateOfBirth(b.dateOfBirth, now)
  if (dob.ok === false) throw new IntakeError(dob.error, 400)

  // The form sends the "I am suffering from" selections joined with '; '.
  const chiefComplaint = optionalText(b.chiefComplaint, 'I am suffering from')
  if (!chiefComplaint) throw new IntakeError('Please tell us at least one problem you are suffering from', 400)

  // Set only by the form's "Agree & submit" button, which accepts the Terms & Conditions.
  if (b.dataCollectionConsentGranted !== true) {
    throw new IntakeError('Consent to the Terms & Conditions is required to complete check-in', 400)
  }

  const gender = b.gender === undefined || b.gender === '' ? undefined : b.gender
  if (gender !== undefined && !GENDERS.includes(gender as (typeof GENDERS)[number])) {
    throw new IntakeError('Gender must be male, female, or other', 400)
  }

  const phone = optionalText(b.phone, 'Phone', 24)
  if (phone && !PHONE.test(phone)) throw new IntakeError('Phone number is not valid', 400)
  const email = optionalText(b.email, 'Email', 254)
  if (email && !EMAIL.test(email)) throw new IntakeError('Email address is not valid', 400)

  const severity = b.symptomSeverity === undefined || b.symptomSeverity === '' ? undefined : b.symptomSeverity
  if (severity !== undefined && !SEVERITIES.includes(severity as (typeof SEVERITIES)[number])) {
    throw new IntakeError('Severity must be Mild, Moderate, or Severe', 400)
  }

  const stagingIds = Array.isArray(b.stagingIds)
    ? b.stagingIds.filter((id): id is string => typeof id === 'string').slice(0, 12)
    : []

  return {
    token,
    fullName,
    dateOfBirth: dob.value,
    gender: gender as PatientIntakePayload['gender'],
    phone,
    email: email?.toLowerCase(),
    address: optionalText(b.address, 'Address', 500),
    emergencyContact: optionalText(b.emergencyContact, 'Emergency contact', 200),
    chiefComplaint,
    symptomsDescription: optionalText(b.symptomsDescription, 'Symptoms'),
    symptomDuration: optionalText(b.symptomDuration, 'When the problem started', 200),
    symptomSeverity: severity as PatientIntakePayload['symptomSeverity'],
    priorTreatment: optionalText(b.priorTreatment, 'Prior treatment'),
    currentMedications: optionalText(b.currentMedications, 'Current medications'),
    knownAllergies: optionalText(b.knownAllergies, 'Known allergies'),
    preferredLanguage: typeof b.preferredLanguage === 'string' && isLocale(b.preferredLanguage) ? b.preferredLanguage : 'en',
    dataCollectionConsentGranted: true,
    stagingIds,
  }
}

/** Same person re-submitting (double tap, refresh after a slow network) within this window gets the same token. */
const REPLAY_WINDOW_MS = 15 * 60 * 1000

/** Version of the Terms & Conditions shown in the check-in form's dialog. Bump when that text materially changes. */
const INTAKE_TERMS_VERSION = 'v2.0-terms'

/**
 * Everything the check-in Terms & Conditions cover. AI_PROCESSING gets both purposes, matching
 * /api/consents: the AI providers process the transcript outside India.
 */
const INTAKE_CONSENTS: { consent_type: ConsentType; purpose: ConsentPurpose }[] = [
  { consent_type: 'PATIENT_DATA_COLLECTION', purpose: 'clinical_documentation' },
  { consent_type: 'CLINICAL_DOCUMENTATION', purpose: 'clinical_documentation' },
  { consent_type: 'CONSULTATION_RECORDING', purpose: 'clinical_documentation' },
  { consent_type: 'AI_PROCESSING', purpose: 'ai_processing' },
  { consent_type: 'AI_PROCESSING', purpose: 'cross_border_ai' },
]

export async function submitPatientIntake(payload: PatientIntakePayload): Promise<{
  patient: Patient
  patientNumber: number
  queueToken: string
  consents: Consent[]
  replayed: boolean
}> {
  const resolved = await resolveIntakeToken(payload.token)
  if (!resolved) {
    throw new IntakeError('Invalid, inactive, or expired intake link token', 404)
  }

  const clinicId = resolved.clinic.id
  const doctorId = resolved.intakeLink.doctor_id || null
  const supabase = createServiceClient()

  // 1. Idempotent replay: identical name + DOB in this clinic within the last few minutes.
  const since = new Date(Date.now() - REPLAY_WINDOW_MS).toISOString()
  const { data: recent } = await supabase
    .from('patients')
    .select('*')
    .eq('clinic_id', clinicId)
    .eq('date_of_birth', payload.dateOfBirth)
    .ilike('full_name', payload.fullName)
    .is('erased_at', null)
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (recent?.patient_number) {
    return {
      patient: recent as Patient,
      patientNumber: recent.patient_number as number,
      queueToken: formatQueueToken(recent.patient_number as number),
      consents: [],
      replayed: true,
    }
  }

  // 2. Duplicate phone within the clinic. Do not reveal who owns the number on a public form.
  if (payload.phone) {
    const { data: existingPatient } = await supabase
      .from('patients')
      .select('id')
      .eq('clinic_id', clinicId)
      .eq('phone', payload.phone)
      .is('erased_at', null)
      .limit(1)
      .maybeSingle()

    if (existingPatient) {
      throw new IntakeError('This phone number is already registered at this clinic. Please check in with reception.', 409)
    }
  }

  // 3. Insert the patient with a clinic-unique number (retries on concurrent allocation).
  const { patient: newPatient, patientNumber } = await insertPatientWithNumber(supabase, clinicId, {
    clinic_id: clinicId,
    doctor_id: doctorId,
    full_name: payload.fullName,
    age: null,
    date_of_birth: payload.dateOfBirth,
    gender: payload.gender || null,
    phone: payload.phone || null,
    email: payload.email || null,
    address: payload.address || null,
    emergency_contact: payload.emergencyContact || null,
    chief_complaint: payload.chiefComplaint,
    symptoms_description: payload.symptomsDescription || null,
    symptom_duration: payload.symptomDuration || null,
    symptom_severity: payload.symptomSeverity || null,
    prior_treatment: payload.priorTreatment || null,
    reported_medications: payload.currentMedications || null,
    known_allergies: payload.knownAllergies || null,
    preferred_language: payload.preferredLanguage || 'en',
  })

  // 4. Record the consents the patient gave by tapping "Agree & submit": the Terms & Conditions cover
  // data collection, clinical documentation, consultation recording and (cross-border) AI processing,
  // so the doctor does not need to collect them again before recording. One multi-row insert.
  const grantedAt = new Date().toISOString()
  const { data: consents, error: consentError } = await supabase
    .from('consents')
    .insert(
      INTAKE_CONSENTS.map(({ consent_type, purpose }) => ({
        patient_id: newPatient.id,
        doctor_id: doctorId,
        clinic_id: clinicId,
        consent_type,
        purpose,
        notice_version: INTAKE_TERMS_VERSION,
        status: 'active',
        method: 'patient_portal_terms_agree',
        granted_at: grantedAt,
        scope: { source: 'patient_intake_form', accepted_via: 'agree_and_submit', intake_link_id: resolved.intakeLink.id },
      })),
    )
    .select()

  if (consentError || !Array.isArray(consents) || consents.length !== INTAKE_CONSENTS.length) {
    // Without the consent records the registration is not lawful; undo it rather than report success
    // (consent rows cascade with the patient).
    await supabase.from('patients').delete().eq('id', newPatient.id).eq('clinic_id', clinicId)
    throw new IntakeError('Registration could not be completed. Please try again or ask reception for help.', 500)
  }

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
    patient: newPatient,
    patientNumber,
    queueToken: formatQueueToken(patientNumber),
    consents: consents as Consent[],
    replayed: false,
  }
}
