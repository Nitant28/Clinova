import { NextResponse } from 'next/server'
import { getAuthorizedClinicContext, verifyConsultationAccess } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'
import { parseReport } from '@/features/report/sop'
import { evaluateReportSafety } from '@/features/medications/safety/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 20

/**
 * POST /api/consultations/:id/medication-safety { report } — checks the prescription pad in the doctor's
 * current (unsaved) report against the patient's allergies, age, pregnancy and conditions, the curated
 * interaction rules and FDA labels. Read-only. Patient facts come from the server copy, never the client.
 */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  let consultation
  try {
    const ctx = await getAuthorizedClinicContext()
    consultation = await verifyConsultationAccess(ctx.clinicId, params.id)
    const body = (await req.json().catch(() => null)) as { report?: unknown } | null
    if (!body?.report || typeof body.report !== 'object') return NextResponse.json({ error: 'report is required' }, { status: 400 })
    if (JSON.stringify(body.report).length > 200_000) return NextResponse.json({ error: 'report is too large' }, { status: 400 })

    const supabase = await createClient()
    const { data: patient } = await supabase
      .from('patients')
      .select('age, date_of_birth, known_allergies')
      .eq('id', consultation.patient_id)
      .eq('clinic_id', ctx.clinicId)
      .maybeSingle()

    const result = await evaluateReportSafety(parseReport(body.report), patient ?? null, { labels: true })
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unauthorized'
    if (message.startsWith('Unauthorized')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (message.startsWith('Forbidden') || !consultation) return NextResponse.json({ error: 'Consultation not found' }, { status: 403 })
    return NextResponse.json({ error: 'Medication safety check is unavailable' }, { status: 500 })
  }
}
