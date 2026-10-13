export type VoiceErrorCode =
  | 'permission_denied'
  | 'not_recording'
  | 'already_recording'
  | 'audio_too_short'
  | 'upload_failed'
  | 'transcription_failed'
  | 'transcription_unreachable'
  | 'empty_transcript'
  | 'persist_failed'

export class VoiceError extends Error {
  readonly code: VoiceErrorCode

  constructor(code: VoiceErrorCode, message: string) {
    super(message)
    this.name = 'VoiceError'
    this.code = code
  }
}

export const PERMISSION_DENIED_MESSAGE =
  'Microphone access was denied. Please allow microphone permission and try again.'
