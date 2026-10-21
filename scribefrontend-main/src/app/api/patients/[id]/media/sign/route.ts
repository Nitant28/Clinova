import { NextResponse } from 'next/server'
import { getAuthorizedClinicContext, verifyPatientAccess } from '@/lib/security/auth'
import { beginDoctorDirectUpload, MediaValidationError } from '@/lib/media/pipeline'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const ctx = await getAuthorizedClinicContext()
    await verifyPatientAccess(ctx.clinicId, params.id)
    const body = await req.json().catch(() => ({}))
    if (body.clinicId || body.storagePath || body.patientId || body.duration_seconds) {
      return NextResponse.json(
        { error: 'Client-supplied clinic, patient, storage path, or duration is not accepted' },
        { status: 400 },
      )
    }
    const signed = await beginDoctorDirectUpload({
      ctx,
      patientId: params.id,
      consultationId: typeof body.consultationId === 'string' ? body.consultationId : null,
      fileName: String(body.fileName || ''),
      mime: String(body.mime || ''),
      byteSize: Number(body.byteSize),
    })
    return NextResponse.json({ ok: true, ...signed })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not authorize upload'
    const status = err instanceof MediaValidationError ? err.status : message.startsWith('Unauthorized') || message.startsWith('Forbidden') ? 403 : 400
    return NextResponse.json({ error: message }, { status })
  }
}
