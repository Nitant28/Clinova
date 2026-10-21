import { NextResponse } from 'next/server'
import { beginIntakeDirectUpload, MediaValidationError } from '@/lib/media/pipeline'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}))
    if (body.clinicId || body.patientId || body.storagePath || body.duration_seconds) {
      return NextResponse.json(
        { error: 'Client-supplied clinic, patient, storage path, or duration is not accepted' },
        { status: 400 },
      )
    }
    const token = String(body.token || '')
    if (!token) return NextResponse.json({ error: 'Intake token is required' }, { status: 400 })
    const signed = await beginIntakeDirectUpload({
      token,
      fileName: String(body.fileName || ''),
      mime: String(body.mime || ''),
      byteSize: Number(body.byteSize),
    })
    return NextResponse.json({
      ok: true,
      storagePath: signed.storagePath,
      signedUrl: signed.signedUrl,
      token: signed.token,
      mime: signed.mime,
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not authorize upload'
    const status = err instanceof MediaValidationError ? err.status : 400
    return NextResponse.json({ error: message }, { status })
  }
}
