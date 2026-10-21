/**
 * Background transcription jobs for long consultations.
 *   POST { consultation_id, path, language_code, duration_seconds } → starts the diarized Sarvam job
 *   GET  ?consultation_id=…                                          → one status check; saves the transcript when done
 */
import { NextResponse } from 'next/server'
import { createSupabaseObjectStore } from '@/lib/media/storage'
import { authorizeTranscription } from '@/features/voice/server/authorize'
import {
  CONSULTATION_AUDIO_BUCKET,
  defaultJobDeps,
  pollTranscriptionJob,
  startTranscriptionJob,
  type JobResult,
} from '@/features/voice/server/transcription-jobs'

// A status check is quick; only a Gemini backup run (after a Sarvam failure) needs the longer window.
export const maxDuration = 300
export const dynamic = 'force-dynamic'

function respond(result: JobResult) {
  if (result.state === 'failed') return NextResponse.json({ success: false, ...result }, { status: 422 })
  return NextResponse.json({ success: true, ...result }, { status: result.state === 'processing' ? 202 : 200 })
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as {
    consultation_id?: unknown
    path?: unknown
    language_code?: unknown
    duration_seconds?: unknown
  } | null
  const consultationId = typeof body?.consultation_id === 'string' ? body.consultation_id : ''
  const auth = await authorizeTranscription(consultationId)
  if (auth.ok === false) return auth.response
  const { ctx, supabase, consultation } = auth.value
  const result = await startTranscriptionJob(
    { supabase, userId: ctx.userId, clinicId: ctx.clinicId, consultation },
    {
      path: typeof body?.path === 'string' ? body.path : '',
      languageCode: typeof body?.language_code === 'string' ? body.language_code : null,
      durationSeconds: Number(body?.duration_seconds) || null,
    },
    defaultJobDeps(createSupabaseObjectStore(CONSULTATION_AUDIO_BUCKET)),
  )
  return respond(result)
}

export async function GET(req: Request) {
  const consultationId = new URL(req.url).searchParams.get('consultation_id') ?? ''
  // Polling only reads/finishes an already-authorized job, so consent and state are not re-checked here.
  const auth = await authorizeTranscription(consultationId, { requireConsent: false, requireTranscribableState: false })
  if (auth.ok === false) return auth.response
  const { ctx, supabase, consultation } = auth.value
  const result = await pollTranscriptionJob(
    { supabase, userId: ctx.userId, clinicId: ctx.clinicId, consultation },
    defaultJobDeps(createSupabaseObjectStore(CONSULTATION_AUDIO_BUCKET)),
  )
  return respond(result)
}
