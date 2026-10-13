import { NextResponse } from 'next/server'
import { MAX_FILES_PER_REQUEST } from '@/lib/media/limits'
import { deleteStagedMedia, MediaValidationError, stagePatientMedia } from '@/lib/media/pipeline'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function statusOf(err: unknown) {
  if (err instanceof MediaValidationError) return err.status
  const message = err instanceof Error ? err.message : ''
  if (message.startsWith('Unauthorized') || message.startsWith('Forbidden') || message.includes('Invalid, expired')) {
    return 403
  }
  return 500
}

export async function POST(req: Request) {
  try {
    const form = await req.formData()
    const token = String(form.get('token') ?? '')
    if (!token) {
      return NextResponse.json({ error: 'Intake token is required' }, { status: 400 })
    }
    if (form.get('patientId') || form.get('clinicId') || form.get('storagePath') || form.get('duration_seconds')) {
      return NextResponse.json(
        { error: 'Client-supplied patient, clinic, storage path, or duration is not accepted' },
        { status: 400 },
      )
    }

    const files = form.getAll('files').filter((item): item is File => item instanceof File && item.size > 0)
    if (!files.length) {
      return NextResponse.json({ error: 'No files attached' }, { status: 400 })
    }
    if (files.length > MAX_FILES_PER_REQUEST) {
      return NextResponse.json({ error: `Upload at most ${MAX_FILES_PER_REQUEST} attachments at a time` }, { status: 400 })
    }

    const media = await stagePatientMedia(token, files)
    return NextResponse.json({ ok: true, media })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not upload patient media'
    return NextResponse.json({ error: message }, { status: statusOf(err) })
  }
}

export async function DELETE(req: Request) {
  try {
    const url = new URL(req.url)
    const token = url.searchParams.get('token') || ''
    const id = url.searchParams.get('id') || ''
    if (!token || !id) {
      return NextResponse.json({ error: 'token and id are required' }, { status: 400 })
    }
    await deleteStagedMedia(token, id)
    return NextResponse.json({ ok: true })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not remove attachment'
    return NextResponse.json({ error: message }, { status: statusOf(err) })
  }
}
