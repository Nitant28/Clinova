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
import { resultFromSarvamJson, transcribeWithSarvamBatch, type SarvamStructuredResult } from './batch-stt'

const SARVAM_STT_URL = 'https://api.sarvam.ai/speech-to-text'
const SARVAM_MODEL = process.env.SARVAM_STT_MODEL?.trim() || 'saaras:v4'
const MAX_RETRIES = 2
const INITIAL_BACKOFF_MS = 1_000

export function getSarvamApiKey(): string | null {
  const key = process.env.SARVAM_API_KEY?.trim()
  return key || null
}

function mapLanguageCode(code?: string): string | undefined {
  if (!code || code === 'unknown') return undefined
  return code
}

function interpretSarvamError(status: number, body: string): Error {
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

function toDocument(result: SarvamStructuredResult): TranscriptDocument {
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

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 60_000)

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
      throw new Error('SARVAM_TIMEOUT: Request timed out after 60 seconds')
    }
    throw err
  }
}

async function restWithRetry(input: {
  base64: string
  mimeType: string
  languageCode?: string
  apiKey: string
}): Promise<SarvamStructuredResult> {
  const langCode = mapLanguageCode(input.languageCode)
  let lastError: Error | null = null
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await attemptRestTranscription(input.base64, input.mimeType, langCode, input.apiKey)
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

  try {
    return await transcribeWithSarvamBatch({
      audio,
      mimeType: input.mimeType,
      languageCode: langCode,
      apiKey,
      model: SARVAM_MODEL,
    })
  } catch (batchErr) {
    console.warn('[sarvam/stt] Batch diarization unavailable, falling back to REST translit:', batchErr)
  }

  return restWithRetry({ ...input, apiKey })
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
