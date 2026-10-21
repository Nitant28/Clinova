/**
 * Sarvam AI Speech-to-Text
 * REST /speech-to-text: transliteration (mode=translit), no speaker diarization.
 * Batch /speech-to-text/job/v1: translit + with_diarization.
 */

import type { SpeechToTextProvider, SpeechToTextInput, SpeechToTextResult } from '@/lib/ai/contracts'
import {
  emptyTranscriptDocument,
  flattenTranscriptDocument,
  romanizeDocument,
  serializeTranscriptDocument,
  type TranscriptDocument,
} from '@/lib/transcript/document'
import { romanizeIndic } from '@/lib/transcript/romanize'
import { SARVAM_REST_NO_DIARIZATION } from '@/lib/transcript/diarization'
import { networkCause, resultFromSarvamJson, transcribeWithSarvamBatch, type SarvamStructuredResult } from './batch-stt'
import { STT_TOTAL_BUDGET_MS } from '@/lib/ai/stt-policy'

/** REST transcribe: https://docs.sarvam.ai/api-reference-docs/speech-to-text/transcribe — diarization is Batch-only. */
const SARVAM_STT_URL = 'https://api.sarvam.ai/speech-to-text'
const SARVAM_MODEL = process.env.SARVAM_STT_MODEL?.trim() || 'saaras:v4'
const MAX_RETRIES = 2
const INITIAL_BACKOFF_MS = 1_000
const REST_ATTEMPT_TIMEOUT_MS = 45_000
/** Diarization (Batch) gets at most this share of the budget; REST translit keeps the rest. */
const BATCH_BUDGET_SHARE = 0.55
/** Sarvam's REST endpoint rejects audio longer than 30 s ("use the batch API"): real consultations are Batch-only. */
const REST_MAX_AUDIO_SECONDS = 30
/** Without a usable REST fallback, Batch may use more of the budget; the rest stays for the route's Gemini backup. */
const LONG_AUDIO_BATCH_SHARE = 0.7
const MIN_REST_WINDOW_MS = 8_000

/**
 * Conservative duration estimate from the upload size. The recorder sends ~32 kbps Opus (≈4 KB/s);
 * WAV is at least 16 kHz 16-bit mono (32 KB/s). Unknown formats return null (treated as possibly short).
 */
export function estimateAudioSeconds(bytes: number, mimeType: string): number | null {
  if (/webm|ogg|opus/i.test(mimeType)) return bytes / 4_000
  if (/wav/i.test(mimeType)) return bytes / 32_000
  return null
}

function isRestTooLong(err: unknown): boolean {
  return err instanceof Error && /maximum limit of 30 seconds|use the batch api/i.test(err.message)
}

export function getSarvamApiKey(): string | null {
  const key = process.env.SARVAM_API_KEY?.trim()
  return key || null
}

function mapLanguageCode(code?: string): string | undefined {
  if (!code || code === 'unknown') return undefined
  return code
}

export function interpretSarvamError(status: number, body: string): Error {
  switch (status) {
    case 401:
    case 403:
      return new Error('SARVAM_AUTH_FAILED: Invalid or missing Sarvam API key')
    case 400:
      return new Error(`SARVAM_BAD_REQUEST: ${body || 'Unsupported audio format or missing parameters'}`)
    case 415:
      return new Error('SARVAM_UNSUPPORTED_FORMAT: Audio format not supported by Sarvam')
    case 422:
      return new Error(`SARVAM_UNPROCESSABLE: ${body || 'Audio could not be processed'}`)
    case 429:
      return new Error('SARVAM_RATE_LIMIT: Rate limit reached — please retry shortly')
    default:
      return new Error(`SARVAM_ERROR_${status}: ${body || 'Transcription service error'}`)
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Converts a Sarvam result (sync or background job) into the stored transcript document. */
export function toDocument(result: SarvamStructuredResult): TranscriptDocument {
  const romanSegments = result.segments.map((seg) => {
    const roman = romanizeIndic(seg.text)
    return {
      ...seg,
      text: roman.text,
      reviewFlag: roman.reviewFlags.length ? roman.reviewFlags.join('; ') : seg.reviewFlag,
    }
  })
  const roleMap: TranscriptDocument['roleMap'] = {}
  for (const seg of romanSegments) {
    if (seg.speakerId) roleMap[seg.speakerId] = 'unassigned'
  }
  return romanizeDocument(
    emptyTranscriptDocument({
      diarizationAvailable: result.diarizationAvailable,
      diarizationLimitation: result.diarizationLimitation,
      languageCode: result.language_code,
      roleMap,
      segments: romanSegments.length
        ? romanSegments
        : result.transcript
          ? [{ speakerId: null, text: romanizeIndic(result.transcript).text }]
          : [],
    }),
  )
}

async function attemptRestTranscription(
  base64Audio: string,
  mimeType: string,
  languageCode: string | undefined,
  apiKey: string,
  deadline: number,
): Promise<SarvamStructuredResult> {
  const audioBuffer = Buffer.from(base64Audio, 'base64')
  const ext = mimeType.includes('mp4') ? 'mp4' : mimeType.includes('ogg') ? 'ogg' : mimeType.includes('wav') ? 'wav' : 'webm'

  const formData = new FormData()
  const audioBlob = new Blob([audioBuffer], { type: mimeType })
  formData.append('file', audioBlob, `audio.${ext}`)
  formData.append('model', SARVAM_MODEL)
  formData.append('mode', 'translit')
  formData.append('with_timestamps', 'true')
  if (languageCode && languageCode !== 'unknown') {
    formData.append('language_code', languageCode)
  }

  const timeoutMs = Math.min(REST_ATTEMPT_TIMEOUT_MS, deadline - Date.now())
  if (timeoutMs < 1_000) throw new Error('SARVAM_TIMEOUT: No time left for transcription')
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetch(SARVAM_STT_URL, {
      method: 'POST',
      headers: { 'api-subscription-key': apiKey },
      body: formData,
      signal: controller.signal,
    })
    clearTimeout(timeoutId)
    const requestId = response.headers.get('x-request-id') ?? undefined
    if (!response.ok) {
      const errorBody = await response.text().catch(() => '')
      throw Object.assign(interpretSarvamError(response.status, errorBody), {
        httpStatus: response.status,
        requestId,
      })
    }
    const json = (await response.json()) as Record<string, unknown>
    const parsed = resultFromSarvamJson(json, languageCode)
    return {
      ...parsed,
      request_id: requestId,
      usedBatch: false,
      diarizationAvailable: parsed.diarizationAvailable,
      diarizationLimitation: parsed.diarizationAvailable ? undefined : SARVAM_REST_NO_DIARIZATION,
      segments: parsed.segments.length
        ? parsed.segments
        : parsed.transcript
          ? [{ speakerId: null, text: parsed.transcript }]
          : [],
    }
  } catch (err) {
    clearTimeout(timeoutId)
    if ((err as Error).name === 'AbortError') {
      throw new Error(`SARVAM_TIMEOUT: Request timed out after ${Math.round(timeoutMs / 1000)} seconds`)
    }
    throw err
  }
}

async function restWithRetry(input: {
  base64: string
  mimeType: string
  languageCode?: string
  apiKey: string
  deadline: number
}): Promise<SarvamStructuredResult> {
  const langCode = mapLanguageCode(input.languageCode)
  let lastError: Error | null = null
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (attempt > 0 && input.deadline - Date.now() < MIN_REST_WINDOW_MS) break
    try {
      return await attemptRestTranscription(input.base64, input.mimeType, langCode, input.apiKey, input.deadline)
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err))
      lastError = error
      const httpStatus = (error as Error & { httpStatus?: number }).httpStatus
      if (httpStatus === 401 || httpStatus === 403 || httpStatus === 400 || httpStatus === 415) throw error
      if (httpStatus === 429) {
        await sleep(INITIAL_BACKOFF_MS * Math.pow(2, attempt) + Math.random() * 500)
        continue
      }
      if (attempt < MAX_RETRIES) await sleep(INITIAL_BACKOFF_MS * Math.pow(2, attempt))
    }
  }
  throw lastError ?? new Error('SARVAM_FAILED: Transcription failed after retries')
}

export async function transcribeWithSarvam(input: {
  base64: string
  mimeType: string
  languageCode?: string
}): Promise<SarvamStructuredResult> {
  const apiKey = getSarvamApiKey()
  if (!apiKey) throw new Error('SARVAM_NOT_CONFIGURED: SARVAM_API_KEY is not set')
  const audio = Buffer.from(input.base64, 'base64')
  const langCode = mapLanguageCode(input.languageCode)
  const started = Date.now()
  const deadline = started + STT_TOTAL_BUDGET_MS
  const estimatedSeconds = estimateAudioSeconds(audio.length, input.mimeType)
  // REST can only help short clips; for a longer recording Batch is the only Sarvam path.
  const restCanHelp = estimatedSeconds === null || estimatedSeconds <= REST_MAX_AUDIO_SECONDS + 2
  let batchFailure: string | null = null

  if ((process.env.SARVAM_DIARIZATION || 'batch').trim().toLowerCase() !== 'off') {
    try {
      return await transcribeWithSarvamBatch({
        audio,
        mimeType: input.mimeType,
        languageCode: langCode,
        apiKey,
        model: SARVAM_MODEL,
        deadline: started + Math.floor(STT_TOTAL_BUDGET_MS * (restCanHelp ? BATCH_BUDGET_SHARE : LONG_AUDIO_BATCH_SHARE)),
      })
    } catch (batchErr) {
      const message = batchErr instanceof Error ? batchErr.message : ''
      // Same key, same account: retrying over REST cannot fix an auth/quota rejection.
      if (/SARVAM_AUTH_FAILED/.test(message)) throw batchErr
      // Network failures carry only a stage and an error code (no bodies, URLs or audio).
      const reason = message.startsWith('SARVAM_BATCH_NETWORK') ? message.slice(0, 80) : message.split(':')[0] || networkCause(batchErr)
      batchFailure = reason
      if (!restCanHelp) {
        console.warn(`[sarvam/stt] Batch diarization failed (${reason}); recording is longer than REST allows`)
        // A provider failure (not "audio rejected"), so the route may still use its backup provider.
        throw new Error(`SARVAM_BATCH_FAILED: ${reason}; recording longer than ${REST_MAX_AUDIO_SECONDS}s needs Batch`)
      }
      console.warn(`[sarvam/stt] Batch diarization unavailable (${reason}); using REST translit`)
    }
  }

  try {
    return await restWithRetry({ ...input, apiKey, deadline })
  } catch (restErr) {
    // The size estimate can be off; REST refusing a long recording is still a provider failure, not bad audio.
    if (isRestTooLong(restErr)) {
      throw new Error(`SARVAM_BATCH_FAILED: ${batchFailure ?? 'batch disabled'}; recording longer than ${REST_MAX_AUDIO_SECONDS}s needs Batch`)
    }
    throw restErr
  }
}

export const sarvamSpeechToText: SpeechToTextProvider = {
  id: 'sarvam',

  async transcribe(input: SpeechToTextInput): Promise<SpeechToTextResult> {
    const result = await transcribeWithSarvam({
      base64: input.base64,
      mimeType: input.mimeType,
      languageCode: input.languageCode,
    })
    const document = toDocument(result)
    const text = flattenTranscriptDocument(document)
    return {
      text,
      model: SARVAM_MODEL,
      provider: 'sarvam',
      languageCode: result.language_code,
      diarizationAvailable: document.diarizationAvailable,
      diarizationLimitation: document.diarizationLimitation,
      segments: document.segments,
      transcriptDocument: serializeTranscriptDocument(document),
    }
  },
}
