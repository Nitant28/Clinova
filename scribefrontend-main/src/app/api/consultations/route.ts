import { NextResponse } from 'next/server'
import { getAuthorizedClinicContext, verifyPatientAccess } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'
import { verifyClinicConsultationQuota } from '@/lib/plans/quota'

export async function POST(req: Request) {
  try {
    const ctx = await getAuthorizedClinicContext()
    await verifyClinicConsultationQuota(ctx.clinicId)

    const body = await req.json()
    const patientId = typeof body.patientId === 'string' ? body.patientId : ''
    if (!patientId) {
      return NextResponse.json({ error: 'patientId is required' }, { status: 400 })
    }

    await verifyPatientAccess(ctx.clinicId, patientId)
    const supabase = await createClient()
    const { data: consultation, error } = await supabase
      .from('consultations')
      .insert({
        doctor_id: ctx.userId,
        clinic_id: ctx.clinicId,
        patient_id: patientId,
        chief_complaint: typeof body.chiefComplaint === 'string' ? body.chiefComplaint : null,
        status: 'CREATED',
        consultation_date: new Date().toISOString(),
      })
      .select('*')
      .single()

    if (error || !consultation?.id) {
      return NextResponse.json({ error: error?.message || 'Could not create consultation' }, { status: 500 })
    }

    return NextResponse.json({ consultation })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not create consultation'
    const status = message.startsWith('Unauthorized') || message.startsWith('Forbidden')
      ? 403
      : message.startsWith('Quota Exceeded')
        ? 429
        : 500
    return NextResponse.json({ error: message }, { status })
  }
}
