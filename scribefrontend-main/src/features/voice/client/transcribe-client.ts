import { MAX_UPLOAD_RECORDING_BYTES, MIN_RECORDING_BYTES } from './audio-recorder'
import { JOB_CLIENT_TIMEOUT_MS, JOB_POLL_INTERVAL_MS, SYNC_MAX_BYTES } from '../limits'
import type { LanguageCode, TranscriptResult } from '../types'

export type TranscriptionPhase = 'uploading' | 'transcribing'

type TranscriptionInput = {
  audio: Blob
  languageCode: LanguageCode
  patientId?: string | null
  consultationId?: string | null
  durationSeconds?: number
  fetchImpl?: typeof fetch
  /** Background jobs only: progress for the UI ("Uploading…", "Transcribing… 1:20"). */
  onPhase?: (phase: TranscriptionPhase, elapsedSeconds?: number) => void
  /** Test hook for the poll delay. */
  sleep?: (ms: number) => Promise<void>
}

export async function requestTranscription(input: TranscriptionInput): Promise<TranscriptResult> {
  if (input.audio.size < MIN_RECORDING_BYTES) {
    return {
      status: 'failed',
      errorCode: 'audio_too_short',
      errorMessage: 'Recording was too short to transcribe',
      retryAllowed: false,
    }
  }
  if (input.audio.size > MAX_UPLOAD_RECORDING_BYTES) {
    return {
      status: 'failed',
      errorCode: 'audio_too_large',
      errorMessage: `Recording is ${(input.audio.size / 1024 / 1024).toFixed(1)} MB, above the ${(MAX_UPLOAD_RECORDING_BYTES / 1024 / 1024).toFixed(1)} MB upload limit. Record the consultation in shorter segments.`,
      retryAllowed: false,
    }
  }

  if (input.audio.size > SYNC_MAX_BYTES) return requestBackgroundTranscription(input)

  const form = new FormData()
  const mime = input.audio.type || 'audio/webm'
  const ext = mime.includes('mp4') ? 'mp4' : mime.includes('ogg') ? 'ogg' : 'webm'
  form.append('audio', input.audio, `recording.${ext}`)
  form.append('language_code', input.languageCode)
  if (input.patientId) form.append('patient_id', input.patientId)
  if (input.consultationId) form.append('consultation_id', input.consultationId)
  if (input.durationSeconds != null) form.append('duration_seconds', String(input.durationSeconds))

  const doFetch = input.fetchImpl ?? fetch
  let res: Response
  try {
    res = await doFetch('/api/voice/transcribe', { method: 'POST', body: form })
  } catch {
    return {
      status: 'failed',
      errorCode: 'upload_failed',
      errorMessage: 'Upload/request failed — could not reach the server',
      retryAllowed: true,
    }
  }

  let json: {
    success?: unknown
    transcript?: unknown
    language_code?: unknown
    consultation_id?: unknown
    diarization_available?: unknown
    diarization_limitation?: unknown
    data?: { transcript?: unknown; diarization_available?: unknown; diarization_limitation?: unknown }
    error?: unknown
    code?: unknown
    retry_allowed?: unknown
    provider?: unknown
    fallback_used?: unknown
    fallback_note?: unknown
  }
  try {
    json = (await res.json()) as typeof json
  } catch {
    return {
      status: 'failed',
      errorCode: res.status === 504 ? 'stt_timeout' : 'transcription_failed',
      errorMessage:
        res.status === 504
          ? 'Transcription timed out on the server. Retry, or record a shorter segment.'
          : res.status === 413
            ? 'Recording is too large for the server. Record shorter segments.'
            : `Transcription failed (HTTP ${res.status}). Please retry.`,
      retryAllowed: res.status !== 413,
    }
  }

  if (!res.ok) {
    const nested = json.error && typeof json.error === 'object' ? json.error as { code?: unknown; message?: unknown } : null
    const code = typeof nested?.code === 'string' ? nested.code : typeof json.code === 'string' ? json.code : 'transcription_failed'
    const message = typeof nested?.message === 'string'
      ? nested.message
      : typeof json.error === 'string'
        ? json.error
        : 'Recording could not be processed. Your consultation is still open. Please retry.'
    return { status: 'failed', errorCode: code, errorMessage: message, retryAllowed: json.retry_allowed !== false }
  }

  const text = (
    typeof json.data?.transcript === 'string' ? json.data.transcript : typeof json.transcript === 'string' ? json.transcript : ''
  ).trim()
  if (!text) {
    return {
      status: 'failed',
      errorCode: 'empty_transcript',
      errorMessage: 'Transcript was empty',
      retryAllowed: true,
    }
  }

  const language = typeof json.language_code === 'string' ? json.language_code : undefined
  const consultationId = typeof json.consultation_id === 'string' ? json.consultation_id : undefined
  const diarizationAvailable = Boolean(
    json.data?.diarization_available ?? json.diarization_available,
  )
  const limitationRaw = json.data?.diarization_limitation ?? json.diarization_limitation
  const diarizationLimitation = typeof limitationRaw === 'string' ? limitationRaw : limitationRaw === null ? null : undefined
  return {
    status: 'completed',
    text,
    language,
    consultationId,
    diarizationAvailable,
    diarizationLimitation,
    provider: typeof json.provider === 'string' ? json.provider : undefined,
    fallbackUsed: json.fallback_used === true,
    fallbackNote: typeof json.fallback_note === 'string' ? json.fallback_note : null,
  }
}

type JobPayload = {
  state?: unknown
  transcript?: unknown
  diarization_available?: unknown
  diarization_limitation?: unknown
  provider?: unknown
  fallback_used?: unknown
  fallback_note?: unknown
  elapsed_seconds?: unknown
  retry_allowed?: unknown
  error?: { code?: unknown; message?: unknown } | string
}

function jobFailure(json: JobPayload | null, fallbackMessage: string): TranscriptResult {
  const nested = json?.error && typeof json.error === 'object' ? json.error : null
  return {
    status: 'failed',
    errorCode: typeof nested?.code === 'string' ? nested.code : 'transcription_failed',
    errorMessage: typeof nested?.message === 'string' ? nested.message : typeof json?.error === 'string' ? json.error : fallbackMessage,
    retryAllowed: json?.retry_allowed !== false,
  }
}

function jobCompleted(json: JobPayload, consultationId?: string | null): TranscriptResult {
  const text = typeof json.transcript === 'string' ? json.transcript.trim() : ''
  if (!text) return { status: 'failed', errorCode: 'empty_transcript', errorMessage: 'Transcript was empty', retryAllowed: true }
  return {
    status: 'completed',
    text,
    consultationId: consultationId ?? undefined,
    diarizationAvailable: json.diarization_available === true,
    diarizationLimitation: typeof json.diarization_limitation === 'string' ? json.diarization_limitation : null,
    provider: typeof json.provider === 'string' ? json.provider : undefined,
    fallbackUsed: json.fallback_used === true,
    fallbackNote: typeof json.fallback_note === 'string' ? json.fallback_note : null,
  }
}

/**
 * Long recordings: upload straight to private storage with a one-time URL, start the background job,
 * then check every few seconds. No single request carries the audio or waits for the transcript.
 */
async function requestBackgroundTranscription(input: TranscriptionInput): Promise<TranscriptResult> {
  const doFetch = input.fetchImpl ?? fetch
  const sleep = input.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const consultationId = input.consultationId ?? ''
  const mime = (input.audio.type || 'audio/webm').split(';')[0].trim() || 'audio/webm'
  const readJson = async (res: Response) => (await res.json().catch(() => null)) as JobPayload | null

  try {
    input.onPhase?.('uploading')
    const signRes = await doFetch('/api/voice/transcribe/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ consultation_id: consultationId, mime_type: mime, byte_size: input.audio.size }),
    })
    const signed = (await signRes.json().catch(() => null)) as (JobPayload & { path?: string; signed_url?: string; token?: string }) | null
    if (!signRes.ok || !signed?.path || !signed.signed_url || !signed.token) return jobFailure(signed, 'Could not prepare the recording upload. Please retry.')

    const put = await doFetch(signed.signed_url, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${signed.token}`, 'Content-Type': mime, 'x-upsert': 'false' },
      body: input.audio,
    })
    if (!put.ok) return { status: 'failed', errorCode: 'upload_failed', errorMessage: 'The recording could not be uploaded. Check the connection and retry.', retryAllowed: true }

    input.onPhase?.('transcribing', 0)
    const startRes = await doFetch('/api/voice/transcribe/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        consultation_id: consultationId,
        path: signed.path,
        language_code: input.languageCode,
        duration_seconds: input.durationSeconds ?? null,
      }),
    })
    let json = await readJson(startRes)
    if (json?.state === 'completed') return jobCompleted(json, consultationId)
    if (!startRes.ok && json?.state !== 'processing') return jobFailure(json, 'Transcription could not be started. Please retry.')

    const deadline = Date.now() + JOB_CLIENT_TIMEOUT_MS
    let networkMisses = 0
    while (Date.now() < deadline) {
      await sleep(JOB_POLL_INTERVAL_MS)
      let pollRes: Response
      try {
        pollRes = await doFetch(`/api/voice/transcribe/jobs?consultation_id=${encodeURIComponent(consultationId)}`)
      } catch {
        // Brief connectivity loss: the job keeps running on the server; keep checking.
        if (++networkMisses > 20) break
        continue
      }
      networkMisses = 0
      json = await readJson(pollRes)
      if (json?.state === 'completed') return jobCompleted(json, consultationId)
      if (json?.state === 'failed' || (!pollRes.ok && pollRes.status !== 202)) return jobFailure(json, 'Transcription failed. Please retry.')
      input.onPhase?.('transcribing', typeof json?.elapsed_seconds === 'number' ? json.elapsed_seconds : undefined)
    }
    return { status: 'failed', errorCode: 'stt_timeout', errorMessage: 'Transcription is taking unusually long. Retry, or reopen the consultation shortly.', retryAllowed: true }
  } catch {
    return { status: 'failed', errorCode: 'upload_failed', errorMessage: 'Upload/request failed — could not reach the server', retryAllowed: true }
  }
}
