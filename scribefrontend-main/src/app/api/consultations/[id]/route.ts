import { NextResponse } from 'next/server'
import { getAuthorizedClinicContext, verifyConsultationAccess } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'
import { isValidStateTransition } from '@/lib/clinical/consultation-state'
import type { ConsultationState } from '@/types/database'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const WRITABLE = [
  'chief_complaint',
  'history_text',
  'examination_text',
  'diagnosis_code',
  'diagnosis_name',
  'current_medications',
  'clinical_notes',
  'final_conclusion',
  'note_text',
  'transcript_text',
  'ai_summary',
  'professional_brief',
  'summary_provider',
] as const

export async function GET(
  _req: Request,
  { params }: { params: { id: string } },
) {
  try {
    const ctx = await getAuthorizedClinicContext()
    const consultation = await verifyConsultationAccess(ctx.clinicId, params.id)
    return NextResponse.json({ consultation })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not load consultation'
    const status = message.startsWith('Unauthorized') || message.startsWith('Forbidden') || message.includes('not found') ? 403 : 500
    return NextResponse.json({ error: message }, { status })
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: { id: string } },
) {
  try {
    const ctx = await getAuthorizedClinicContext()
    const consultation = await verifyConsultationAccess(ctx.clinicId, params.id)
    const body = await req.json()
    const patch: Record<string, unknown> = {}

    for (const key of WRITABLE) {
      if (key in body) patch[key] = body[key]
    }

    if (body.status) {
      const next = body.status as ConsultationState
      if (next !== consultation.status) {
        if (!isValidStateTransition(consultation.status, next)) {
          return NextResponse.json(
            { error: `Cannot move consultation from ${consultation.status} to ${next}` },
            { status: 409 },
          )
        }
        patch.status = next
      }
    }

    if (patch.status === 'COMPLETED') {
      patch.transcript_text = null
    }

    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: 'No updatable fields provided' }, { status: 400 })
    }

    const supabase = await createClient()
    const { data, error } = await supabase
      .from('consultations')
      .update(patch)
      .eq('id', params.id)
      .eq('clinic_id', ctx.clinicId)
      .select('*')
      .single()

    if (error || !data) {
      return NextResponse.json({ error: error?.message || 'Could not update consultation' }, { status: 500 })
    }

    return NextResponse.json({ consultation: data })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not update consultation'
    const status = message.startsWith('Unauthorized') || message.startsWith('Forbidden') || message.includes('not found') ? 403 : 500
    return NextResponse.json({ error: message }, { status })
  }
}
