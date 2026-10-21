export const SUPPORTED_LANGUAGES = [
  { code: 'hi-IN', label: 'Hindi' },
  { code: 'en-IN', label: 'English' },
  { code: 'ta-IN', label: 'Tamil' },
  { code: 'te-IN', label: 'Telugu' },
  { code: 'kn-IN', label: 'Kannada' },
  { code: 'ml-IN', label: 'Malayalam' },
  { code: 'mr-IN', label: 'Marathi' },
  { code: 'bn-IN', label: 'Bengali' },
  { code: 'gu-IN', label: 'Gujarati' },
  { code: 'pa-IN', label: 'Punjabi' },
] as const

export type LanguageCode = (typeof SUPPORTED_LANGUAGES)[number]['code']

export type RecordingUiState = 'idle' | 'recording' | 'paused' | 'stopped'

export type ProcessingStatus =
  | 'not_started'
  | 'queued'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'cancelled'

export type TranscriptResult =
  | { status: 'not_started' }
  | { status: 'processing' }
  | {
      status: 'completed'
      text: string
      language?: string
      consultationId?: string
      diarizationAvailable?: boolean
      diarizationLimitation?: string | null
      provider?: string
      fallbackUsed?: boolean
      fallbackNote?: string | null
    }
  | { status: 'failed'; errorCode: string; errorMessage: string; retryAllowed?: boolean }
