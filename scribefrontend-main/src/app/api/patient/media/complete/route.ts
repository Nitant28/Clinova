import { NextResponse } from 'next/server'
import { finalizeIntakeDirectUpload, MediaValidationError } from '@/lib/media/pipeline'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}))
    if (body.clinicId || body.patientId || body.duration_seconds) {
      return NextResponse.json(
        { error: 'Client-supplied clinic, patient, or duration is not accepted' },
        { status: 400 },
      )
    }
    const token = String(body.token || '')
    if (!token) return NextResponse.json({ error: 'Intake token is required' }, { status: 400 })
    const media = await finalizeIntakeDirectUpload({
      token,
      storagePath: String(body.storagePath || ''),
      originalName: typeof body.fileName === 'string' ? body.fileName : null,
      declaredMime: typeof body.mime === 'string' ? body.mime : null,
    })
    return NextResponse.json({ ok: true, media: [media] })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not finalize upload'
    const status = err instanceof MediaValidationError ? err.status : 400
    return NextResponse.json({ error: message }, { status })
  }
}
