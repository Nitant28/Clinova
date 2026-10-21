import type { SupabaseClient } from '@supabase/supabase-js'
import type { Patient } from '@/types/database'

const UNIQUE_VIOLATION = '23505'
const MAX_ATTEMPTS = 5

/**
 * Inserts a patient with the next clinic-scoped patient_number.
 * idx_patients_clinic_number (clinic_id, patient_number) is unique, so two simultaneous
 * registrations that read the same "highest" number collide; the loser re-reads and retries
 * instead of failing the registration.
 */
export async function insertPatientWithNumber(
  supabase: SupabaseClient,
  clinicId: string,
  row: Record<string, unknown>,
  options: { floor?: number } = {},
): Promise<{ patient: Patient; patientNumber: number }> {
  const floor = options.floor ?? 100
  let lastMessage = 'Database error'

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const { data: highest, error: readError } = await supabase
      .from('patients')
      .select('patient_number')
      .eq('clinic_id', clinicId)
      .order('patient_number', { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle()

    if (readError) throw new Error('Could not allocate patient number')

    const patientNumber = Math.max(floor, (highest?.patient_number as number | null) ?? floor) + 1 + attempt
    const { data, error } = await supabase
      .from('patients')
      .insert({ ...row, patient_number: patientNumber })
      .select('*')
      .single()

    if (!error && data) return { patient: data as Patient, patientNumber }
    lastMessage = error?.message || lastMessage
    if (error?.code !== UNIQUE_VIOLATION) break
  }

  throw new Error(`Failed to create patient record: ${lastMessage}`)
}
