import { NextResponse } from 'next/server'
import { getAuthorizedClinicContext, verifyPatientAccess } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'
import { MAX_FILES_PER_REQUEST } from '@/lib/media/limits'
import { ingestDoctorMedia, MediaValidationError } from '@/lib/media/pipeline'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const ctx = await getAuthorizedClinicContext()
    await verifyPatientAccess(ctx.clinicId, params.id)
    const supabase = await createClient()
    const { data, error } = await supabase
      .from('patient_media')
      .select('id, file_name, mime_type, document_type, source, created_at, consultation_id, uploaded_by, file_size')
      .eq('patient_id', params.id)
      .eq('clinic_id', ctx.clinicId)
      .order('created_at', { ascending: false })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }
    return NextResponse.json({ media: data ?? [] })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not load media'
    const status = message.startsWith('Unauthorized') || message.startsWith('Forbidden') || message.includes('not found') ? 403 : 500
    return NextResponse.json({ error: message }, { status })
  }
}

export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const ctx = await getAuthorizedClinicContext()
    await verifyPatientAccess(ctx.clinicId, params.id)

    const form = await req.formData()
    if (form.get('clinicId') || form.get('storagePath') || form.get('patientId') || form.get('duration_seconds')) {
      return NextResponse.json(
        { error: 'Client-supplied clinic, patient, storage path, or duration is not accepted' },
        { status: 400 },
      )
    }
    const consultationId = typeof form.get('consultationId') === 'string' ? String(form.get('consultationId')) : undefined
    const files = form.getAll('files').filter((item): item is File => item instanceof File && item.size > 0)
    if (!files.length) {
      return NextResponse.json({ error: 'No files attached' }, { status: 400 })
    }
    if (files.length > MAX_FILES_PER_REQUEST) {
      return NextResponse.json({ error: `Upload at most ${MAX_FILES_PER_REQUEST} files` }, { status: 400 })
    }

    const media = await ingestDoctorMedia({
      ctx,
      patientId: params.id,
      consultationId: consultationId || null,
      files,
    })
    return NextResponse.json({ ok: true, media })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not upload media'
    const status =
      err instanceof MediaValidationError
        ? err.status
        : message.startsWith('Unauthorized') || message.startsWith('Forbidden')
          ? 403
          : 400
    return NextResponse.json({ error: message }, { status: status === 400 && message.startsWith('Unauthorized') ? 403 : status })
  }
}
