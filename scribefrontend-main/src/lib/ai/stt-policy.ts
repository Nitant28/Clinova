/**
 * Transcription policy shared by the route and the provider adapters.
 */

/**
 * Vercel serverless functions reject request bodies above ~4.5 MB before our code runs.
 * Recording is capped below that (the recorder uses ~32 kbps Opus ≈ 17 minutes per 4 MB).
 * Self-hosted deployments can raise it with STT_MAX_AUDIO_MB.
 */
export const MAX_TRANSCRIBE_AUDIO_BYTES = Math.floor(
  (Number(process.env.STT_MAX_AUDIO_MB) > 0 ? Number(process.env.STT_MAX_AUDIO_MB) : 4.2) * 1024 * 1024,
)

/** Total time the STT provider may spend inside one request (route maxDuration is 120 s). */
export const STT_TOTAL_BUDGET_MS = Number(process.env.STT_TOTAL_BUDGET_MS) > 0 ? Number(process.env.STT_TOTAL_BUDGET_MS) : 100_000

/**
 * Backup provider after a Sarvam *failure* (never to second-guess an empty result).
 * Default: Gemini whenever a Gemini key is configured — measured equal to Sarvam on accuracy and speaker
 * labels (tests/security/live/stt-bakeoff). AI_STT_FALLBACK=off disables it. The route additionally
 * requires the patient's cross-border AI consent, because Gemini processes audio outside India.
 */
export function sttFallbackProvider(): 'gemini' | null {
  const setting = (process.env.AI_STT_FALLBACK || '').trim().toLowerCase()
  if (['off', 'none', 'false', '0'].includes(setting)) return null
  if (setting === 'gemini') return 'gemini'
  return process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim() ? 'gemini' : null
}

export type SttErrorClass = {
  code:
    | 'stt_not_configured'
    | 'stt_auth_failed'
    | 'stt_timeout'
    | 'stt_rate_limit'
    | 'audio_rejected'
    | 'stt_malformed_response'
    | 'stt_provider_error'
  status: number
  message: string
  retryable: boolean
}

const CLASSES: Record<SttErrorClass['code'], Omit<SttErrorClass, 'code'>> = {
  stt_not_configured: { status: 503, retryable: false, message: 'Speech-to-text is not configured. Please contact your administrator.' },
  stt_auth_failed: { status: 503, retryable: false, message: 'Speech-to-text credentials were rejected. Please contact your administrator.' },
  stt_timeout: { status: 504, retryable: true, message: 'Transcription timed out. Retry, or record a shorter segment.' },
  stt_rate_limit: { status: 429, retryable: true, message: 'The transcription service is busy. Wait a moment and retry.' },
  audio_rejected: { status: 422, retryable: true, message: 'The speech service could not process this audio. Please record again.' },
  stt_malformed_response: { status: 502, retryable: true, message: 'The speech service returned an unreadable response. Please retry.' },
  stt_provider_error: { status: 502, retryable: true, message: 'The speech service failed. Your consultation is still open — please retry.' },
}

/** Maps provider errors (or an already-classified code) to a user-safe category. Never echoes provider bodies. */
export function classifySttError(err: unknown): SttErrorClass {
  if (typeof err === 'string' && err in CLASSES) {
    const code = err as SttErrorClass['code']
    return { code, ...CLASSES[code] }
  }
  const message = err instanceof Error ? err.message : String(err ?? '')
  let code: SttErrorClass['code'] = 'stt_provider_error'
  if (/SARVAM_NOT_CONFIGURED|GEMINI_API_KEY is not set/.test(message)) code = 'stt_not_configured'
  else if (/SARVAM_AUTH_FAILED/.test(message)) code = 'stt_auth_failed'
  else if (/TIMEOUT|aborted|AbortError|TimeoutError/i.test(message) || (err as Error)?.name === 'TimeoutError') code = 'stt_timeout'
  else if (/SARVAM_RATE_LIMIT/.test(message)) code = 'stt_rate_limit'
  else if (/SARVAM_BAD_REQUEST|SARVAM_UNSUPPORTED_FORMAT|SARVAM_UNPROCESSABLE/.test(message)) code = 'audio_rejected'
  else if (/unexpected JSON|missing job_id|missing file_url|SyntaxError|MALFORMED/i.test(message)) code = 'stt_malformed_response'
  return { code, ...CLASSES[code] }
}
