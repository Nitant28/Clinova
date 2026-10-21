/**
 * Background transcription for long consultations (tested to 15 min; designed for 30+).
 *
 *   browser ──(signed upload)──▶ private bucket consultation-audio
 *   POST /api/voice/transcribe/jobs  → Sarvam Batch job started (diarized), job saved on the consultation
 *   GET  /api/voice/transcribe/jobs  → one short status check per call; on completion the transcript is saved
 *
 * The audio object exists only while transcription runs and is deleted on completion or terminal failure.
 * A Sarvam failure falls back to diarized Gemini only with the patient's cross-border AI consent, and a
 * Gemini transcript that stops early is rejected rather than saved as complete.
 */
import { randomUUID } from 'crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { ObjectStore } from '@/lib/media/storage'
import { checkSarvamBatchJob, networkCause, startSarvamBatchJob, type SarvamJobCheck } from '@/lib/ai/providers/sarvam/batch-stt'
import { estimateAudioSeconds, getSarvamApiKey, toDocument } from '@/lib/ai/providers/sarvam/stt'
import { looksIncomplete, transcribeWithGeminiDiarized } from '@/lib/ai/providers/gemini/diarized-stt'
import { classifySttError, sttFallbackProvider } from '@/lib/ai/stt-policy'
import { hasActiveConsent } from '@/features/consent/services/consent'
import { logAudit } from '@/lib/security/audit'
import { isValidStateTransition } from '@/lib/clinical/consultation-state'
import {
  emptyTranscriptDocument,
  flattenTranscriptDocument,
  parseTranscriptDocument,
  romanizeDocument,
  serializeTranscriptDocument,
  type TranscriptDocument,
  type TranscriptSegment,
} from '@/lib/transcript/document'
import { GEMINI_NO_DIARIZATION } from '@/lib/transcript/diarization'
import { MAX_JOB_AUDIO_BYTES } from '@/features/voice/limits'

export const CONSULTATION_AUDIO_BUCKET = 'consultation-audio'
export { MAX_JOB_AUDIO_BYTES }
export const MIN_JOB_AUDIO_BYTES = 1_000
/** A Sarvam job still running after this long is treated as failed. 15 min of audio measured 30 s. */
export const SARVAM_JOB_MAX_MS = 20 * 60_000
/** A Gemini backup run older than this is assumed dead (e.g. the function was stopped). */
export const FALLBACK_LEASE_MS = 5 * 60_000
export const ALLOWED_AUDIO_MIME = ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/aac']

export type SttJob = {
  provider: 'sarvam'
  job_id: string
  audio_path: string
  mime_type: string
  language_code: string | null
  duration_seconds: number | null
  bytes: number
  started_at: string
  state: 'processing' | 'fallback_running'
  fallback_started_at?: string | null
}

export type JobResult =
  | { state: 'idle' }
  | { state: 'processing'; elapsed_seconds: number; provider: string }
  | {
      state: 'completed'
      transcript: string
      display_transcript: string
      segments: TranscriptSegment[]
      diarization_available: boolean
      diarization_limitation: string | null
      provider: string
      model: string
      fallback_used: boolean
      fallback_note: string | null
    }
  | { state: 'failed'; error: { code: string; message: string }; retry_allowed: boolean }

export type JobDeps = {
  store: ObjectStore
  startSarvam: (audio: Buffer, mimeType: string, languageCode?: string) => Promise<string>
  checkSarvam: (jobId: string, languageCode?: string) => Promise<SarvamJobCheck>
  gemini: (audio: Buffer, mimeType: string, languageCode: string | undefined, deadlineMs: number) => Promise<{ segments: TranscriptSegment[]; model: string }>
  fallbackEnabled: () => boolean
  now: () => number
}

export function defaultJobDeps(store: ObjectStore): JobDeps {
  const model = process.env.SARVAM_STT_MODEL?.trim() || 'saaras:v4'
  const apiKey = () => {
    const key = getSarvamApiKey()
    if (!key) throw new Error('SARVAM_NOT_CONFIGURED: SARVAM_API_KEY is not set')
    return key
  }
  return {
    store,
    startSarvam: (audio, mimeType, languageCode) =>
      startSarvamBatchJob({ audio, mimeType, languageCode, apiKey: apiKey(), model, deadline: Date.now() + 90_000 }),
    checkSarvam: (jobId, languageCode) => checkSarvamBatchJob({ apiKey: apiKey(), jobId, languageCode }),
    gemini: (audio, mimeType, languageCode, deadlineMs) =>
      transcribeWithGeminiDiarized({ base64: audio.toString('base64'), mimeType, languageCode, deadlineMs }),
    fallbackEnabled: () => sttFallbackProvider() === 'gemini',
    now: () => Date.now(),
  }
}

function extensionFor(mime: string) {
  if (mime.includes('ogg')) return 'ogg'
  if (mime.includes('mp4') || mime.includes('aac')) return 'm4a'
  if (mime.includes('mpeg')) return 'mp3'
  if (mime.includes('wav')) return 'wav'
  return 'webm'
}

export function normalizeAudioMime(mime: string | null | undefined): string {
  return (mime || 'audio/webm').split(';')[0].trim().toLowerCase() || 'audio/webm'
}

export function audioObjectPath(clinicId: string, consultationId: string, mime: string) {
  return `${clinicId}/${consultationId}/${randomUUID()}.${extensionFor(mime)}`
}

/** The uploaded object must be one this server issued for this clinic and consultation. */
export function isOwnAudioPath(path: string, clinicId: string, consultationId: string) {
  return (
    typeof path === 'string' &&
    path.startsWith(`${clinicId}/${consultationId}/`) &&
    /^[0-9a-f-]+\/[0-9a-f-]+\/[0-9a-f-]+\.(webm|ogg|m4a|mp3|wav)$/i.test(path)
  )
}

function parseJob(raw: unknown): SttJob | null {
  if (!raw || typeof raw !== 'object') return null
  const job = raw as Partial<SttJob>
  if (job.provider !== 'sarvam' || typeof job.job_id !== 'string' || typeof job.audio_path !== 'string') return null
  return job as SttJob
}

type Ctx = { supabase: SupabaseClient; userId: string; clinicId: string; consultation: { id: string; patient_id: string; status: string; transcript_text?: string | null; stt_job?: unknown } }

async function removeAudio(deps: JobDeps, path: string) {
  try {
    await deps.store.remove(path)
  } catch {
    // Best effort; the object is private and service-only. A later start for this consultation retries cleanup.
  }
}

function completedFrom(document: TranscriptDocument, provider: string, model: string, fallbackUsed: boolean, fallbackNote: string | null): JobResult {
  return {
    state: 'completed',
    transcript: serializeTranscriptDocument(document),
    display_transcript: flattenTranscriptDocument(document),
    segments: document.segments,
    diarization_available: document.diarizationAvailable,
    diarization_limitation: document.diarizationLimitation ?? null,
    provider,
    model,
    fallback_used: fallbackUsed,
    fallback_note: fallbackNote,
  }
}

async function persistTranscript(c: Ctx, deps: JobDeps, job: SttJob | null, document: TranscriptDocument, meta: { provider: string; model: string; fallbackUsed: boolean; fallbackNote: string | null }): Promise<JobResult> {
  const stored = serializeTranscriptDocument(document)
  const effective =
    c.consultation.status === 'RECORDING' || isValidStateTransition(c.consultation.status as never, 'RECORDING' as never)
      ? 'RECORDING'
      : c.consultation.status
  const nextStatus = isValidStateTransition(effective as never, 'PROCESSING' as never) ? 'PROCESSING' : undefined
  const { error } = await c.supabase
    .from('consultations')
    .update({ transcript_text: stored, stt_job: null, ...(nextStatus ? { status: nextStatus } : {}) })
    .eq('id', c.consultation.id)
    .eq('clinic_id', c.clinicId)
    .neq('status', 'COMPLETED')
  if (error) {
    return { state: 'failed', error: { code: 'transcript_not_saved', message: 'Transcription finished but could not be saved. Please retry.' }, retry_allowed: true }
  }
  if (job) await removeAudio(deps, job.audio_path)
  await logAudit(c.supabase, c.userId, {
    action: 'ai_process',
    resourceType: 'consultation',
    resourceId: c.consultation.id,
    patientId: c.consultation.patient_id,
    metadata: { route: 'voice/transcribe/jobs', provider: meta.provider, model: meta.model, fallback_used: meta.fallbackUsed, status: 'completed', bytes: job?.bytes ?? null },
  })
  return completedFrom(document, meta.provider, meta.model, meta.fallbackUsed, meta.fallbackNote)
}

async function fail(c: Ctx, deps: JobDeps, job: SttJob | null, code: string, message: string, retryAllowed = true): Promise<JobResult> {
  await c.supabase
    .from('consultations')
    .update({ status: 'TRANSCRIPTION_FAILED', stt_job: null })
    .eq('id', c.consultation.id)
    .eq('clinic_id', c.clinicId)
    .neq('status', 'COMPLETED')
  if (job) await removeAudio(deps, job.audio_path)
  return { state: 'failed', error: { code, message }, retry_allowed: retryAllowed }
}

/** Sarvam could not produce a transcript: try the diarized Gemini backup if allowed, otherwise fail clearly. */
async function fallbackOrFail(c: Ctx, deps: JobDeps, job: SttJob, primaryCode: string, audio?: Buffer): Promise<JobResult> {
  const eligible =
    deps.fallbackEnabled() &&
    !['stt_not_configured', 'stt_auth_failed', 'audio_rejected'].includes(primaryCode) &&
    (await hasActiveConsent(c.supabase, c.consultation.patient_id, 'cross_border_ai'))
  if (!eligible) {
    const classified = classifySttError(primaryCode as never)
    return fail(c, deps, job, primaryCode, classified.message, classified.retryable)
  }

  await c.supabase
    .from('consultations')
    .update({ stt_job: { ...job, state: 'fallback_running', fallback_started_at: new Date(deps.now()).toISOString() } })
    .eq('id', c.consultation.id)
    .eq('clinic_id', c.clinicId)

  try {
    const bytes = audio ?? (await deps.store.download(job.audio_path))
    const result = await deps.gemini(bytes, job.mime_type, job.language_code ?? undefined, 240_000)
    const duration = job.duration_seconds ?? estimateAudioSeconds(job.bytes, job.mime_type)
    if (!result.segments.some((s) => s.text.trim())) return fail(c, deps, job, 'empty_transcript', 'No speech was detected in the recording. Check the microphone and retry.')
    if (looksIncomplete(result.segments, duration)) {
      console.warn('[voice/jobs] Gemini backup returned an incomplete transcript; rejected')
      return fail(c, deps, job, 'stt_incomplete', 'The backup speech service returned only part of the recording. Please retry.')
    }
    const labelled = result.segments.some((s) => s.speakerId != null)
    const document = romanizeDocument(
      emptyTranscriptDocument({
        diarizationAvailable: labelled,
        diarizationLimitation: labelled ? undefined : GEMINI_NO_DIARIZATION,
        languageCode: job.language_code ?? undefined,
        segments: result.segments,
      }),
    )
    return persistTranscript(c, deps, job, document, {
      provider: 'gemini',
      model: result.model,
      fallbackUsed: true,
      fallbackNote: 'The primary speech service was unavailable, so this transcript came from the Gemini backup (speaker labels included). Review it before relying on it.',
    })
  } catch (err) {
    console.warn(`[voice/jobs] Gemini backup failed: ${classifySttError(err).code} (${networkCause(err)})`)
    const classified = classifySttError(primaryCode as never)
    return fail(c, deps, job, primaryCode, classified.message, true)
  }
}

export async function startTranscriptionJob(
  c: Ctx,
  input: { path: string; languageCode?: string | null; durationSeconds?: number | null },
  deps: JobDeps,
): Promise<JobResult> {
  if (!isOwnAudioPath(input.path, c.clinicId, c.consultation.id)) {
    return { state: 'failed', error: { code: 'invalid_upload', message: 'The uploaded recording does not belong to this consultation.' }, retry_allowed: false }
  }

  // A newer recording replaces any job still in flight; its audio is cleaned up.
  const previous = parseJob(c.consultation.stt_job)
  if (previous && previous.audio_path !== input.path) await removeAudio(deps, previous.audio_path)

  let audio: Buffer
  try {
    audio = await deps.store.download(input.path)
  } catch {
    return { state: 'failed', error: { code: 'upload_missing', message: 'The recording upload did not complete. Please retry.' }, retry_allowed: true }
  }
  if (audio.length < MIN_JOB_AUDIO_BYTES || audio.length > MAX_JOB_AUDIO_BYTES) {
    await removeAudio(deps, input.path)
    return { state: 'failed', error: { code: 'audio_size', message: 'The recording is too short or too long to transcribe.' }, retry_allowed: false }
  }

  if (c.consultation.status !== 'RECORDING' && isValidStateTransition(c.consultation.status as never, 'RECORDING' as never)) {
    await c.supabase.from('consultations').update({ status: 'RECORDING' }).eq('id', c.consultation.id).eq('clinic_id', c.clinicId)
    c.consultation.status = 'RECORDING'
  }

  const mimeType = normalizeAudioMime(input.path.endsWith('.ogg') ? 'audio/ogg' : input.path.endsWith('.m4a') ? 'audio/mp4' : input.path.endsWith('.wav') ? 'audio/wav' : input.path.endsWith('.mp3') ? 'audio/mpeg' : 'audio/webm')
  const duration = Number.isFinite(input.durationSeconds) && (input.durationSeconds ?? 0) > 0 ? Math.min(Number(input.durationSeconds), 6 * 3600) : null
  const job: SttJob = {
    provider: 'sarvam',
    job_id: '',
    audio_path: input.path,
    mime_type: mimeType,
    language_code: input.languageCode ?? null,
    duration_seconds: duration,
    bytes: audio.length,
    started_at: new Date(deps.now()).toISOString(),
    state: 'processing',
  }

  try {
    job.job_id = await deps.startSarvam(audio, mimeType, input.languageCode ?? undefined)
  } catch (err) {
    const code = classifySttError(err).code
    console.warn(`[voice/jobs] Sarvam job could not start: ${code} (${networkCause(err)})`)
    return fallbackOrFail(c, deps, job, code, audio)
  }

  const { error } = await c.supabase
    .from('consultations')
    .update({ stt_job: job })
    .eq('id', c.consultation.id)
    .eq('clinic_id', c.clinicId)
    .neq('status', 'COMPLETED')
  if (error) return fail(c, deps, job, 'job_not_saved', 'Transcription could not be started. Please retry.')
  return { state: 'processing', elapsed_seconds: 0, provider: 'sarvam' }
}

export async function pollTranscriptionJob(c: Ctx, deps: JobDeps): Promise<JobResult> {
  const job = parseJob(c.consultation.stt_job)
  if (!job) {
    const doc = parseTranscriptDocument(c.consultation.transcript_text ?? null)
    return doc && flattenTranscriptDocument(doc).trim() ? completedFrom(doc, 'stored', '', false, null) : { state: 'idle' }
  }
  const elapsed = Math.round((deps.now() - Date.parse(job.started_at)) / 1000)

  if (job.state === 'fallback_running') {
    const since = Date.parse(job.fallback_started_at ?? job.started_at)
    if (deps.now() - since < FALLBACK_LEASE_MS) return { state: 'processing', elapsed_seconds: elapsed, provider: 'gemini' }
    return fail(c, deps, job, 'stt_timeout', 'Transcription did not finish. Please retry.')
  }

  if (deps.now() - Date.parse(job.started_at) > SARVAM_JOB_MAX_MS) {
    return fallbackOrFail(c, deps, job, 'stt_timeout')
  }

  let check: SarvamJobCheck
  try {
    check = await deps.checkSarvam(job.job_id, job.language_code ?? undefined)
  } catch (err) {
    const code = classifySttError(err).code
    // Credentials do not heal by waiting; anything else (network blip, 5xx) is checked again on the next poll.
    if (code === 'stt_auth_failed' || code === 'stt_not_configured') return fallbackOrFail(c, deps, job, code)
    return { state: 'processing', elapsed_seconds: elapsed, provider: 'sarvam' }
  }

  if (check.state === 'running') return { state: 'processing', elapsed_seconds: elapsed, provider: 'sarvam' }
  if (check.state === 'failed') return fallbackOrFail(c, deps, job, 'stt_provider_error')

  const document = romanizeDocument(toDocument(check.result))
  if (!flattenTranscriptDocument(document).trim()) {
    return fail(c, deps, job, 'empty_transcript', 'No speech was detected in the recording. Check the microphone and retry, or document manually.')
  }
  return persistTranscript(c, deps, job, document, { provider: 'sarvam', model: process.env.SARVAM_STT_MODEL?.trim() || 'saaras:v4', fallbackUsed: false, fallbackNote: null })
}
