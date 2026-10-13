import { MIN_RECORDING_BYTES } from './audio-recorder'
import type { LanguageCode, TranscriptResult } from '../types'

export async function requestTranscription(input: {
  audio: Blob
  languageCode: LanguageCode
  patientId?: string | null
  consultationId?: string | null
  durationSeconds?: number
  fetchImpl?: typeof fetch
}): Promise<TranscriptResult> {
  if (input.audio.size < MIN_RECORDING_BYTES) {
    return {
      status: 'failed',
      errorCode: 'audio_too_short',
      errorMessage: 'Recording was too short to transcribe',
    }
  }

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
  }
  try {
    json = (await res.json()) as typeof json
  } catch {
    return {
      status: 'failed',
      errorCode: 'transcription_failed',
      errorMessage: 'Transcription failed',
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
    return { status: 'failed', errorCode: code, errorMessage: message }
  }

  const text = (
    typeof json.data?.transcript === 'string' ? json.data.transcript : typeof json.transcript === 'string' ? json.transcript : ''
  ).trim()
  if (!text) {
    return {
      status: 'failed',
      errorCode: 'empty_transcript',
      errorMessage: 'Transcript was empty',
    }
  }

  const language = typeof json.language_code === 'string' ? json.language_code : undefined
  const consultationId = typeof json.consultation_id === 'string' ? json.consultation_id : undefined
  const diarizationAvailable = Boolean(
    json.data?.diarization_available ?? json.diarization_available,
  )
  const limitationRaw = json.data?.diarization_limitation ?? json.diarization_limitation
  const diarizationLimitation = typeof limitationRaw === 'string' ? limitationRaw : limitationRaw === null ? null : undefined
  return { status: 'completed', text, language, consultationId, diarizationAvailable, diarizationLimitation }
}
