import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getAuthorizedClinicContext, verifyConsultationAccess, type ClinicContext } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'
import { hasActiveConsentType } from '@/features/consent/services/consent'
import type { Consultation } from '@/types/database'

/** Consultation states from which (re)transcription is allowed. */
export const TRANSCRIBABLE_STATES = [
  'CREATED',
  'CONSENT_PENDING',
  'CONSENT_GRANTED',
  'RECORDING',
  'PROCESSING',
  'TRANSCRIPTION_FAILED',
  'AI_PROCESSING_FAILED',
  'AI_REVIEW',
  'DOCTOR_REVIEW',
  'CLINICAL_ENTRY',
]

export function failure(status: number, code: string, message: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ success: false, error: { code, message }, ...extra }, { status })
}

export type AuthorizedTranscription = {
  ctx: ClinicContext
  supabase: SupabaseClient
  consultation: Consultation & { stt_job?: unknown }
}

/**
 * Same checks as the original transcription route: signed-in clinician, consultation in their clinic,
 * explicit recording consent, and a state that still accepts a transcript.
 */
export async function authorizeTranscription(
  consultationId: string,
  opts: { requireConsent?: boolean; requireTranscribableState?: boolean } = {},
): Promise<{ ok: true; value: AuthorizedTranscription } | { ok: false; response: NextResponse }> {
  let ctx: ClinicContext
  try {
    ctx = await getAuthorizedClinicContext()
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unauthorized'
    return { ok: false, response: failure(message.startsWith('Forbidden') ? 403 : 401, 'unauthorized', message) }
  }
  if (!consultationId) {
    return { ok: false, response: failure(400, 'consultation_required', 'Consultation ID is required before transcription') }
  }
  let consultation: AuthorizedTranscription['consultation']
  try {
    consultation = await verifyConsultationAccess(ctx.clinicId, consultationId)
  } catch {
    return { ok: false, response: failure(403, 'unauthorized', 'Forbidden: Consultation not found in this clinic') }
  }
  const supabase = (await createClient()) as unknown as SupabaseClient
  if (opts.requireConsent !== false && !(await hasActiveConsentType(supabase, consultation.patient_id, 'CONSULTATION_RECORDING'))) {
    return { ok: false, response: failure(403, 'consent_required', 'Patient consent to record this consultation is required before transcription.') }
  }
  if (opts.requireTranscribableState !== false && !TRANSCRIBABLE_STATES.includes(consultation.status)) {
    return {
      ok: false,
      response: failure(409, 'invalid_state', `Consultation is ${consultation.status} and cannot be transcribed.`, { currentState: consultation.status }),
    }
  }
  return { ok: true, value: { ctx, supabase, consultation } }
}
