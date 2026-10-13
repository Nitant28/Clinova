import type { TranscriptSegment } from './document'

export type ProviderDiarizationEntry = {
  transcript?: unknown
  text?: unknown
  speaker_id?: unknown
  speakerId?: unknown
  speaker?: unknown
  start_time_seconds?: unknown
  end_time_seconds?: unknown
  startTimeSeconds?: unknown
  endTimeSeconds?: unknown
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value)
  return undefined
}

function asText(entry: ProviderDiarizationEntry): string {
  if (typeof entry.transcript === 'string') return entry.transcript.trim()
  if (typeof entry.text === 'string') return entry.text.trim()
  return ''
}

function asSpeakerId(entry: ProviderDiarizationEntry): string | null {
  const raw = entry.speaker_id ?? entry.speakerId ?? entry.speaker
  if (raw == null || raw === '') return null
  return String(raw)
}

/**
 * Map provider diarization entries to segments.
 * Does not infer Doctor/Patient from wording.
 */
export function parseProviderDiarization(json: Record<string, unknown>): TranscriptSegment[] | null {
  const raw = json.diarized_transcript ?? json.diarization
  let entries: ProviderDiarizationEntry[] = []
  if (Array.isArray(raw)) {
    entries = raw as ProviderDiarizationEntry[]
  } else if (raw && typeof raw === 'object' && Array.isArray((raw as { entries?: unknown }).entries)) {
    entries = (raw as { entries: ProviderDiarizationEntry[] }).entries
  }
  const segments: TranscriptSegment[] = []
  for (const entry of entries) {
    const text = asText(entry)
    if (!text) continue
    segments.push({
      speakerId: asSpeakerId(entry),
      text,
      startTimeSeconds: asNumber(entry.start_time_seconds ?? entry.startTimeSeconds),
      endTimeSeconds: asNumber(entry.end_time_seconds ?? entry.endTimeSeconds),
    })
  }

  if (segments.length === 0) return null
  if (!segments.some((seg) => seg.speakerId != null)) return null
  return segments
}

export const SARVAM_REST_NO_DIARIZATION =
  'Sarvam REST POST /speech-to-text does not support speaker diarization. Diarization is only available on Batch POST /speech-to-text/job/v1 with with_diarization=true.'

export const GEMINI_NO_DIARIZATION =
  'Gemini STT fallback does not provide validated speaker diarization. Speaker labels were not assigned.'
