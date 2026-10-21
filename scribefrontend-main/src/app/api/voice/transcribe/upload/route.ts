/**
 * Issues a one-time signed upload URL for a consultation recording, so long recordings (15–30+ min) go
 * straight to private storage instead of through a serverless request body (~4.5 MB limit).
 */
import { NextResponse } from 'next/server'
import { createSupabaseObjectStore } from '@/lib/media/storage'
import { authorizeTranscription, failure } from '@/features/voice/server/authorize'
import {
  ALLOWED_AUDIO_MIME,
  CONSULTATION_AUDIO_BUCKET,
  MAX_JOB_AUDIO_BYTES,
  MIN_JOB_AUDIO_BYTES,
  audioObjectPath,
  normalizeAudioMime,
} from '@/features/voice/server/transcription-jobs'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { consultation_id?: unknown; mime_type?: unknown; byte_size?: unknown } | null
  const consultationId = typeof body?.consultation_id === 'string' ? body.consultation_id : ''
  const auth = await authorizeTranscription(consultationId)
  if (auth.ok === false) return auth.response

  const mime = normalizeAudioMime(typeof body?.mime_type === 'string' ? body.mime_type : '')
  const bytes = Number(body?.byte_size)
  if (!ALLOWED_AUDIO_MIME.includes(mime)) return failure(415, 'unsupported_audio', 'This recording format is not supported.')
  if (!Number.isFinite(bytes) || bytes < MIN_JOB_AUDIO_BYTES) return failure(400, 'audio_too_short', 'Recording was too short to transcribe.')
  if (bytes > MAX_JOB_AUDIO_BYTES) {
    return failure(413, 'audio_too_large', `Recording is ${(bytes / 1024 / 1024).toFixed(1)} MB; the limit is ${(MAX_JOB_AUDIO_BYTES / 1024 / 1024).toFixed(0)} MB (about 55 minutes).`)
  }

  const { ctx, consultation } = auth.value
  const path = audioObjectPath(ctx.clinicId, consultation.id, mime)
  try {
    const signed = await createSupabaseObjectStore(CONSULTATION_AUDIO_BUCKET).createSignedUpload(path)
    return NextResponse.json({ success: true, path: signed.path, signed_url: signed.signedUrl, token: signed.token, mime_type: mime })
  } catch {
    return failure(503, 'upload_unavailable', 'Recording storage is unavailable right now. Please retry.', { retry_allowed: true })
  }
}
