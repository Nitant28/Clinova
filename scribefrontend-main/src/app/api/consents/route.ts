import { NextResponse } from 'next/server'
import { getAuthorizedClinicContext, verifyPatientAccess } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'
import { NOTICE_VERSION } from '@/features/consent/components/PrivacyNotice'
import type { ConsentType } from '@/types/database'

const ALLOWED: ConsentType[] = [
  'PATIENT_DATA_COLLECTION',
  'CONSULTATION_RECORDING',
  'CLINICAL_DOCUMENTATION',
  'AI_PROCESSING',
]

export async function POST(req: Request) {
  try {
    const ctx = await getAuthorizedClinicContext()
    const body = await req.json()
    const patientId = typeof body.patientId === 'string' ? body.patientId : ''
    const types = Array.isArray(body.types) ? body.types.filter((t: unknown) => ALLOWED.includes(t as ConsentType)) : []
    if (!patientId || types.length === 0) {
      return NextResponse.json({ error: 'patientId and consent types are required' }, { status: 400 })
    }

    await verifyPatientAccess(ctx.clinicId, patientId)
    const supabase = await createClient()
    const rows = types.map((consent_type: ConsentType) => ({
      patient_id: patientId,
      doctor_id: ctx.userId,
      clinic_id: ctx.clinicId,
      consent_type,
      purpose: consent_type === 'AI_PROCESSING' ? 'ai_processing' : 'clinical_documentation',
      notice_version: NOTICE_VERSION,
      status: 'active',
      method: 'doctor_mediated',
      granted_at: new Date().toISOString(),
      scope: { source: 'consultation_wizard' },
    }))

    if (types.includes('AI_PROCESSING')) {
      rows.push({
        patient_id: patientId,
        doctor_id: ctx.userId,
        clinic_id: ctx.clinicId,
        consent_type: 'AI_PROCESSING',
        purpose: 'cross_border_ai',
        notice_version: NOTICE_VERSION,
        status: 'active',
        method: 'doctor_mediated',
        granted_at: new Date().toISOString(),
        scope: { source: 'consultation_wizard' },
      })
    }

    const { data, error } = await supabase.from('consents').insert(rows).select('*')
    if (error) {
      return NextResponse.json({ error: error.message || 'Could not record consent' }, { status: 500 })
    }

    return NextResponse.json({ consents: data })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not record consent'
    const status = message.startsWith('Unauthorized') || message.startsWith('Forbidden')
      ? 403
      : message.includes('not found')
        ? 404
        : 500
    return NextResponse.json({ error: message }, { status })
  }
}
