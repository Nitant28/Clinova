import { notFound } from 'next/navigation'
import { createClient } from '@/lib/db/supabase/server'
import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { formatDob, formatPatientAge } from '@/lib/clinical/age'
import { parsePrescriptions } from '@/features/medications/prescription'
import { PatientChartView } from './PatientChartView'

export const dynamic = 'force-dynamic'

export default async function PatientDetailPage({ params }: { params: { id: string } }) {
  const ctx = await getAuthorizedClinicContext()
  const supabase = await createClient()

  // All reads are keyed by the requested id and scoped to the clinic, so they run in one parallel round-trip.
  const [{ data: patient, error }, { data: consultations }, { data: media }, { data: consents }] = await Promise.all([
    supabase.from('patients').select('*').eq('id', params.id).eq('clinic_id', ctx.clinicId).is('erased_at', null).maybeSingle(),
    supabase
      .from('consultations')
      .select('id, consultation_date, chief_complaint, diagnosis_name, diagnosis_code, current_medications, status')
      .eq('patient_id', params.id)
      .eq('clinic_id', ctx.clinicId)
      .order('consultation_date', { ascending: false })
      .limit(50),
    supabase
      .from('patient_media')
      .select('id, file_name, mime_type, document_type, source, created_at')
      .eq('patient_id', params.id)
      .eq('clinic_id', ctx.clinicId)
      .order('created_at', { ascending: false }),
    supabase
      .from('consents')
      .select('id, consent_type, status, granted_at, method')
      .eq('patient_id', params.id)
      .eq('clinic_id', ctx.clinicId)
      .order('granted_at', { ascending: false }),
  ])

  if (error || !patient) notFound()

  return (
    <PatientChartView
      patient={{
        id: patient.id,
        full_name: patient.full_name,
        patient_number: patient.patient_number ?? null,
        age_label: formatPatientAge(patient),
        dob_label: formatDob(patient.date_of_birth),
        gender: patient.gender,
        phone: patient.phone,
        email: patient.email,
        preferred_language: patient.preferred_language,
        address: patient.address ?? null,
        emergency_contact: patient.emergency_contact ?? null,
        chief_complaint: patient.chief_complaint,
        symptoms_description: patient.symptoms_description,
        symptom_duration: patient.symptom_duration,
        symptom_severity: patient.symptom_severity,
        known_allergies: patient.known_allergies ?? null,
        reported_medications: patient.reported_medications ?? null,
        prior_treatment: patient.prior_treatment ?? null,
        created_at: patient.created_at,
      }}
      consultations={(consultations ?? []).map((c) => ({
        id: c.id,
        consultation_date: c.consultation_date,
        chief_complaint: c.chief_complaint,
        diagnosis_name: c.diagnosis_name,
        diagnosis_code: c.diagnosis_code,
        status: c.status,
        medications: parsePrescriptions(c.current_medications).map((m) => [m.name, m.dose].filter(Boolean).join(' ')),
      }))}
      consents={consents ?? []}
      media={media ?? []}
    />
  )
}
