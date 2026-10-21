import { NextResponse } from 'next/server'
import { getAuthorizedClinicContext, verifyConsultationAccess, verifyPatientAccess } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'
import { NOTICE_VERSION } from '@/features/consent/components/PrivacyNotice'
import { logAudit } from '@/lib/security/audit'
import type { ConsentPurpose, ConsentType } from '@/types/database'

const ALLOWED: ConsentType[] = [
  'PATIENT_DATA_COLLECTION',
  'CONSULTATION_RECORDING',
  'CLINICAL_DOCUMENTATION',
  'AI_PROCESSING',
]

/** AI providers used for transcription/summaries process data outside India, so AI consent covers both purposes. */
function purposesFor(type: ConsentType): ConsentPurpose[] {
  return type === 'AI_PROCESSING' ? ['ai_processing', 'cross_border_ai'] : ['clinical_documentation']
}

export async function POST(req: Request) {
  try {
    const ctx = await getAuthorizedClinicContext()
    const body = await req.json().catch(() => ({}))
    const patientId = typeof body.patientId === 'string' ? body.patientId : ''
    const types: ConsentType[] = Array.isArray(body.types)
      ? Array.from(new Set(body.types.filter((t: unknown): t is ConsentType => ALLOWED.includes(t as ConsentType))))
      : []
    if (!patientId || types.length === 0) {
      return NextResponse.json({ error: 'patientId and consent types are required' }, { status: 400 })
    }

    await verifyPatientAccess(ctx.clinicId, patientId)
    let consultationId: string | null = null
    if (typeof body.consultationId === 'string' && body.consultationId) {
      const consultation = await verifyConsultationAccess(ctx.clinicId, body.consultationId)
      if (consultation.patient_id !== patientId) {
        return NextResponse.json({ error: 'Forbidden: Consultation does not belong to this patient' }, { status: 403 })
      }
      consultationId = consultation.id
    }

    const supabase = await createClient()

    // Idempotent: repeated clicks or retries must not pile up duplicate active grants.
    const { data: existing, error: existingError } = await supabase
      .from('consents')
      .select('consent_type, purpose')
      .eq('patient_id', patientId)
      .eq('status', 'active')
    if (existingError) {
      return NextResponse.json({ error: 'Could not read existing consent' }, { status: 500 })
    }
    const active = new Set((existing ?? []).map((row) => `${row.consent_type}:${row.purpose}`))

    const grantedAt = new Date().toISOString()
    const rows = types.flatMap((consent_type) =>
      purposesFor(consent_type)
        .filter((purpose) => !active.has(`${consent_type}:${purpose}`))
        .map((purpose) => ({
          patient_id: patientId,
          doctor_id: ctx.userId,
          clinic_id: ctx.clinicId,
          consent_type,
          purpose,
          notice_version: NOTICE_VERSION,
          status: 'active',
          method: 'doctor_mediated',
          granted_at: grantedAt,
          scope: { source: 'consultation', consultation_id: consultationId },
        })),
    )

    if (rows.length === 0) {
      return NextResponse.json({ consents: [], alreadyActive: types })
    }

    const { data, error } = await supabase.from('consents').insert(rows).select('id, consent_type, purpose, status, granted_at')
    if (error) {
      return NextResponse.json({ error: 'Could not record consent' }, { status: 500 })
    }

    await logAudit(supabase, ctx.userId, {
      action: 'create',
      resourceType: 'consent',
      patientId,
      metadata: { consent_types: types, consultation_id: consultationId },
    })

    return NextResponse.json({ consents: data })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not record consent'
    const status = message.startsWith('Unauthorized') || message.startsWith('Forbidden')
      ? 403
      : message.includes('not found')
        ? 404
        : 500
    return NextResponse.json({ error: status === 500 ? 'Could not record consent' : message }, { status })
  }
}
