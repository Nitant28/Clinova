import { NextResponse } from 'next/server'
import { createClient } from '@/lib/db/supabase/server'
import { hasActiveConsent } from '@/features/consent/services/consent'
import { getAuthorizedClinicContext, verifyConsultationAccess, verifyPatientAccess } from '@/lib/security/auth'
import type { Consultation, ConsentPurpose, Patient } from '@/types/database'

type GuardOk = {
  ok: true
  supabase: Awaited<ReturnType<typeof createClient>>
  userId: string
  clinicId: string
  patient: Patient
  consultation: Consultation | null
}

type GuardFail = {
  ok: false
  response: NextResponse
}

function fail(status: number, error: string, code?: string): GuardFail {
  return { ok: false, response: NextResponse.json(code ? { error, code } : { error }, { status }) }
}

/**
 * Server-side gate for every route that sends patient data to an AI provider.
 * 1. Authenticated doctor with an active clinic context (Super Admin is rejected by the context).
 * 2. Patient (and consultation, when given) belongs to that clinic — not just RLS-filtered.
 * 3. Active consent for the purpose.
 */
export async function guardAiConsent(
  patientId: unknown,
  purpose: ConsentPurpose,
  options: { consultationId?: unknown } = {},
): Promise<GuardOk | GuardFail> {
  if (typeof patientId !== 'string' || !patientId.trim()) {
    return fail(400, 'patientId is required')
  }

  let ctx
  try {
    ctx = await getAuthorizedClinicContext()
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unauthorized'
    return fail(message.startsWith('Forbidden') ? 403 : 401, message.startsWith('Forbidden') ? message : 'Unauthorized')
  }

  let patient: Patient
  let consultation: Consultation | null = null
  try {
    patient = await verifyPatientAccess(ctx.clinicId, patientId)
    if (options.consultationId !== undefined && options.consultationId !== null && options.consultationId !== '') {
      if (typeof options.consultationId !== 'string') return fail(400, 'consultationId must be a string')
      consultation = await verifyConsultationAccess(ctx.clinicId, options.consultationId)
      if (consultation.patient_id !== patient.id) {
        return fail(403, 'Forbidden: Consultation does not belong to this patient')
      }
    }
  } catch {
    return fail(403, 'Forbidden: Patient not found in this clinic')
  }

  try {
    const supabase = await createClient()
    const allowed = await hasActiveConsent(supabase, patient.id, purpose)
    if (!allowed) {
      return fail(403, 'Active patient consent for AI processing is required. Record consent in the consultation first.', 'consent_required')
    }
    return { ok: true, supabase, userId: ctx.userId, clinicId: ctx.clinicId, patient, consultation }
  } catch {
    return fail(500, 'Authorization failed')
  }
}
