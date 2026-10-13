import type { RecordingUiState } from '../types'

export function formatElapsed(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

export function deriveRecordingUiState(input: {
  isRecording: boolean
  elapsed: number
  hasTranscript: boolean
}): RecordingUiState {
  if (input.isRecording) return 'recording'
  if (input.hasTranscript || input.elapsed > 0) return 'stopped'
  return 'idle'
}
