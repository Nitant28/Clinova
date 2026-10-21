import { NextResponse } from 'next/server'
import { getAuthorizedClinicContext, verifyPatientAccess } from '@/lib/security/auth'
import { finalizeDoctorDirectUpload, MediaValidationError } from '@/lib/media/pipeline'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const ctx = await getAuthorizedClinicContext()
    await verifyPatientAccess(ctx.clinicId, params.id)
    const body = await req.json().catch(() => ({}))
    if (body.clinicId || body.patientId || body.duration_seconds) {
      return NextResponse.json(
        { error: 'Client-supplied clinic, patient, or duration is not accepted' },
        { status: 400 },
      )
    }
    const media = await finalizeDoctorDirectUpload({
      ctx,
      patientId: params.id,
      consultationId: typeof body.consultationId === 'string' ? body.consultationId : null,
      storagePath: String(body.storagePath || ''),
      originalName: typeof body.fileName === 'string' ? body.fileName : null,
      declaredMime: typeof body.mime === 'string' ? body.mime : null,
    })
    return NextResponse.json({ ok: true, media: [media] })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not finalize upload'
    const status = err instanceof MediaValidationError ? err.status : message.startsWith('Unauthorized') || message.startsWith('Forbidden') ? 403 : 400
    return NextResponse.json({ error: message }, { status })
  }
}
