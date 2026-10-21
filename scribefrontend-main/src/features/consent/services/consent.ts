import type { SupabaseClient } from '@supabase/supabase-js'
import type { ConsentPurpose, ConsentType } from '@/types/database'

/**
 * Consent helpers — DPDP Act 2023 s.6 + DPDP Rules 2025 Rule 3.
 * Consent is doctor-mediated in-app (patient acknowledges the privacy notice
 * at intake). One row per (patient, purpose); withdrawal flips status, with
 * ease "comparable to that with which consent was given" (Rule 3(c)(i)).
 */

export const ALL_CONSENT_PURPOSES: ConsentPurpose[] = [
  'clinical_documentation',
  'ai_processing',
  'cross_border_ai',
]

export async function hasActiveConsent(
  supabase: SupabaseClient,
  patientId: string,
  purpose: ConsentPurpose,
): Promise<boolean> {
  const allowedPurposes = purpose === 'cross_border_ai' ? ['cross_border_ai', 'ai_processing'] : [purpose]
  const { data, error } = await supabase
    .from('consents')
    .select('id')
    .eq('patient_id', patientId)
    .in('purpose', allowedPurposes)
    .eq('status', 'active')
    .limit(1)
    .maybeSingle()
  if (error) return false
  return !!data
}

/**
 * Consent for a specific act (e.g. CONSULTATION_RECORDING). Purpose alone is not enough:
 * intake data-collection consent shares the clinical_documentation purpose but does not
 * authorise recording a consultation.
 */
export async function hasActiveConsentType(
  supabase: SupabaseClient,
  patientId: string,
  consentType: ConsentType,
): Promise<boolean> {
  const { data, error } = await supabase
    .from('consents')
    .select('id')
    .eq('patient_id', patientId)
    .eq('consent_type', consentType)
    .eq('status', 'active')
    .limit(1)
    .maybeSingle()
  if (error) return false
  return !!data
}

export async function recordConsent(
  supabase: SupabaseClient,
  args: {
    patientId: string
    doctorId: string
    purposes: ConsentPurpose[]
    noticeVersion: string
    scope?: Record<string, unknown>
  },
): Promise<{ error: string | null }> {
  const rows = args.purposes.map((purpose) => ({
    patient_id: args.patientId,
    doctor_id: args.doctorId,
    purpose,
    notice_version: args.noticeVersion,
    scope: args.scope ?? {},
    status: 'active' as const,
    method: 'in_app_doctor_mediated',
  }))
  const { error } = await supabase.from('consents').insert(rows)
  return { error: error?.message ?? null }
}

export async function withdrawConsent(
  supabase: SupabaseClient,
  patientId: string,
  purpose?: ConsentPurpose,
): Promise<{ error: string | null }> {
  let q = supabase
    .from('consents')
    .update({ status: 'withdrawn', withdrawn_at: new Date().toISOString() })
    .eq('patient_id', patientId)
    .eq('status', 'active')
  if (purpose) q = q.eq('purpose', purpose)
  const { error } = await q
  return { error: error?.message ?? null }
}
