import { NextResponse } from 'next/server'
import { getAuthorizedClinicContext, verifyPatientAccess } from '@/lib/security/auth'
import { getClinicalSummaryProvider } from '@/lib/ai/registry'
import { guardAiConsent } from '@/lib/security/api-consent-guard'
import { logAudit } from '@/lib/security/audit'

export const runtime = 'nodejs'

export async function POST(req: Request) {
  try {
    const ctx = await getAuthorizedClinicContext()
    const body = await req.json()
    const patientId = typeof body.patientId === 'string' ? body.patientId : ''
    if (!patientId) {
      return NextResponse.json({ error: 'patientId is required' }, { status: 400 })
    }
    await verifyPatientAccess(ctx.clinicId, patientId)

    const guard = await guardAiConsent(patientId, 'ai_processing')
    if (guard.ok === false) return guard.response

    const provider = getClinicalSummaryProvider()
    const result = await provider.summarize({
      transcript: typeof body.transcript === 'string' ? body.transcript : undefined,
      note: typeof body.note === 'string' ? body.note : undefined,
      diagnosis: typeof body.diagnosis === 'string' ? body.diagnosis : undefined,
      examination: typeof body.examination === 'string' ? body.examination : undefined,
      medications: typeof body.medications === 'string' ? body.medications : undefined,
      region: typeof body.region === 'string' ? body.region : undefined,
      patientName: typeof body.patientName === 'string' ? body.patientName : undefined,
      verified: Array.isArray(body.verified) ? body.verified : undefined,
    })

    await logAudit(guard.supabase, guard.userId, {
      action: 'ai_process',
      resourceType: 'consultation',
      patientId,
      metadata: { route: 'professional-summary', provider: result.provider, model: result.model },
    })

    return NextResponse.json(result)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Summary unavailable'
    const status = message.startsWith('Unauthorized') || message.startsWith('Forbidden') || message.includes('not found') ? 403 : 500
    return NextResponse.json({ error: message }, { status })
  }
}
