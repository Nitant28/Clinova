import { NextResponse } from 'next/server'
import { getAuthorizedClinicContext, verifyConsultationAccess } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'
import { isValidStateTransition } from '@/lib/clinical/consultation-state'
import { logAudit } from '@/lib/security/audit'
import { isAnatomicalRegion } from '@/features/questionnaire/schemas'
import type { ConsultationState } from '@/types/database'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const TEXT_FIELDS = [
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
  'diagnosis_source',
] as const

const MAX_TEXT = 60_000
const DIAGNOSIS_SOURCES = ['icd10cm_2022', 'clinic_quick_pick']
const DIAGNOSIS_STATUSES = ['working', 'confirmed']

class PatchError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

function errorStatus(message: string) {
  if (message.startsWith('Unauthorized')) return 401
  if (message.startsWith('Forbidden') || message.includes('not found')) return 403
  return 500
}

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
    return NextResponse.json({ error: message }, { status: errorStatus(message) })
  }
}

function buildPatch(body: Record<string, unknown>): Record<string, unknown> {
  const patch: Record<string, unknown> = {}
  for (const key of TEXT_FIELDS) {
    if (!(key in body)) continue
    const value = body[key]
    if (value === null || value === '') {
      patch[key] = null
    } else if (typeof value === 'string') {
      if (value.length > MAX_TEXT) throw new PatchError(`${key} is too long`, 400)
      patch[key] = value
    } else {
      throw new PatchError(`${key} must be text`, 400)
    }
  }
  if ('diagnosis_source' in patch && patch.diagnosis_source !== null && !DIAGNOSIS_SOURCES.includes(String(patch.diagnosis_source))) {
    throw new PatchError('diagnosis_source is not a recognised catalogue', 400)
  }
  if ('diagnosis_status' in body) {
    const value = body.diagnosis_status
    if (value !== null && !DIAGNOSIS_STATUSES.includes(String(value))) {
      throw new PatchError('diagnosis_status must be working or confirmed', 400)
    }
    patch.diagnosis_status = value
  }
  if ('region' in body) {
    if (body.region !== null && !isAnatomicalRegion(body.region)) throw new PatchError('region must be ear, nose, or throat', 400)
    patch.region = body.region
  }
  return patch
}

export async function PATCH(
  req: Request,
  { params }: { params: { id: string } },
) {
  try {
    const ctx = await getAuthorizedClinicContext()
    const consultation = await verifyConsultationAccess(ctx.clinicId, params.id)
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    const patch = buildPatch(body)
    const requested = typeof body.status === 'string' ? (body.status as ConsultationState) : null

    // Finalized records are immutable. A repeated "finalize" (double click, retry after a dropped
    // response) is answered idempotently instead of erroring or overwriting the signed record.
    if (consultation.status === 'COMPLETED' || consultation.status === ('completed' as ConsultationState)) {
      if (requested === 'COMPLETED') {
        return NextResponse.json({ consultation, alreadyFinalized: true })
      }
      return NextResponse.json(
        { error: 'This consultation is finalized and can no longer be edited.', code: 'locked' },
        { status: 409 },
      )
    }

    if (requested && requested !== consultation.status) {
      if (!isValidStateTransition(consultation.status, requested)) {
        return NextResponse.json(
          { error: `Cannot move consultation from ${consultation.status} to ${requested}` },
          { status: 409 },
        )
      }
      patch.status = requested
    }

    if (patch.status === 'COMPLETED') {
      const diagnosis = (('diagnosis_name' in patch ? patch.diagnosis_name : consultation.diagnosis_name) as string | null)?.trim()
      const note = (
        ('note_text' in patch ? patch.note_text : consultation.note_text) ||
        ('clinical_notes' in patch ? patch.clinical_notes : consultation.clinical_notes)
      ) as string | null
      if (!diagnosis) {
        return NextResponse.json({ error: 'A diagnosis is required before the consultation can be finalized.' }, { status: 422 })
      }
      if (!note?.trim()) {
        return NextResponse.json({ error: 'A clinician-reviewed note is required before finalizing.' }, { status: 422 })
      }
      // Raw transcript is not retained once the doctor signs the record.
      patch.transcript_text = null
      patch.finalized_by = ctx.userId
      patch.finalized_at = new Date().toISOString()
    }

    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: 'No updatable fields provided' }, { status: 400 })
    }

    const supabase = await createClient()
    // Compare-and-swap on status: two concurrent requests cannot both move the state machine,
    // and an edit can never land on a record that was finalized a moment earlier.
    const { data, error } = await supabase
      .from('consultations')
      .update(patch)
      .eq('id', params.id)
      .eq('clinic_id', ctx.clinicId)
      .eq('status', consultation.status)
      .select('*')
      .maybeSingle()

    if (error) {
      return NextResponse.json({ error: 'Could not update consultation' }, { status: 500 })
    }
    if (!data) {
      const fresh = await verifyConsultationAccess(ctx.clinicId, params.id)
      if (fresh.status === 'COMPLETED' && patch.status === 'COMPLETED') {
        return NextResponse.json({ consultation: fresh, alreadyFinalized: true })
      }
      return NextResponse.json(
        { error: 'The consultation was changed elsewhere. Reload and try again.', code: 'conflict', consultation: fresh },
        { status: 409 },
      )
    }

    if (patch.status === 'COMPLETED') {
      await logAudit(supabase, ctx.userId, {
        action: 'update',
        resourceType: 'consultation',
        resourceId: params.id,
        patientId: consultation.patient_id,
        metadata: {
          event: 'consultation_finalized',
          diagnosis_source: data.diagnosis_source ?? null,
          diagnosis_status: data.diagnosis_status ?? null,
        },
      })
    }

    return NextResponse.json({ consultation: data })
  } catch (err) {
    if (err instanceof PatchError) {
      return NextResponse.json({ error: err.message }, { status: err.status })
    }
    const message = err instanceof Error ? err.message : 'Could not update consultation'
    const status = errorStatus(message)
    return NextResponse.json({ error: status === 500 ? 'Could not update consultation' : message }, { status })
  }
}
