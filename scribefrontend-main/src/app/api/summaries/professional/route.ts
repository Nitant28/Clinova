import { NextResponse } from 'next/server'
import { getClinicalSummaryProvider } from '@/lib/ai/registry'
import { guardAiConsent } from '@/lib/security/api-consent-guard'
import { logAudit } from '@/lib/security/audit'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 45

/**
 * Visit report + doctor brief. Gemini when available; otherwise a deterministic summary built from
 * the visit fields, returned with provider "structured" so the UI never presents it as AI output.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const guard = await guardAiConsent(body.patientId, 'ai_processing', { consultationId: body.consultationId })
  if (guard.ok === false) return guard.response

  try {
    const provider = getClinicalSummaryProvider()
    const result = await provider.summarize({
      transcript: typeof body.transcript === 'string' ? body.transcript.slice(0, 24_000) : undefined,
      note: typeof body.note === 'string' ? body.note.slice(0, 24_000) : undefined,
      diagnosis: typeof body.diagnosis === 'string' ? body.diagnosis : undefined,
      examination: typeof body.examination === 'string' ? body.examination : undefined,
      medications: typeof body.medications === 'string' ? body.medications : undefined,
      region: typeof body.region === 'string' ? body.region : undefined,
      patientName: typeof body.patientName === 'string' ? body.patientName : undefined,
      verified: Array.isArray(body.verified) ? body.verified.slice(0, 30) : undefined,
    })

    await logAudit(guard.supabase, guard.userId, {
      action: 'ai_process',
      resourceType: 'consultation',
      resourceId: guard.consultation?.id ?? null,
      patientId: guard.patient.id,
      metadata: { route: 'professional-summary', provider: result.provider, model: result.model },
    })

    return NextResponse.json({ ...result, ai_generated: result.provider !== 'structured' })
  } catch {
    return NextResponse.json({ error: 'Summary unavailable' }, { status: 503 })
  }
}
