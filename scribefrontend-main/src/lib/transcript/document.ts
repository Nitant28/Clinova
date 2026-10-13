import { romanizeIndic } from './romanize'

export const TRANSCRIPT_FORMAT = 'medikiosk_transcript_v1'

export type SpeakerRole = 'unassigned' | 'patient' | 'doctor' | 'other'

export type TranscriptSegment = {
  speakerId: string | null
  text: string
  startTimeSeconds?: number
  endTimeSeconds?: number
  reviewFlag?: string
}

export type TranscriptDocument = {
  format: typeof TRANSCRIPT_FORMAT
  script: 'latin'
  diarizationAvailable: boolean
  diarizationLimitation?: string
  roleMap: Record<string, SpeakerRole>
  segments: TranscriptSegment[]
  languageCode?: string
}

export function emptyTranscriptDocument(partial?: Partial<TranscriptDocument>): TranscriptDocument {
  return {
    format: TRANSCRIPT_FORMAT,
    script: 'latin',
    diarizationAvailable: false,
    roleMap: {},
    segments: [],
    ...partial,
  }
}

export function speakerOrdinal(speakerId: string, orderedIds: string[]): number {
  const idx = orderedIds.indexOf(speakerId)
  return idx >= 0 ? idx + 1 : Number.parseInt(speakerId, 10) + 1
}

export function orderedSpeakerIds(segments: TranscriptSegment[]): string[] {
  const ids: string[] = []
  for (const seg of segments) {
    if (seg.speakerId == null || seg.speakerId === '') continue
    if (!ids.includes(seg.speakerId)) ids.push(seg.speakerId)
  }
  return ids
}

export function speakerHeading(speakerId: string | null, role: SpeakerRole | undefined, orderedIds: string[]): string {
  if (speakerId == null || speakerId === '') return 'TRANSCRIPT'
  const n = speakerOrdinal(speakerId, orderedIds)
  const base = `SPEAKER ${n}`
  if (role === 'patient') return `${base} — PATIENT`
  if (role === 'doctor') return `${base} — DOCTOR`
  if (role === 'other') return `${base} — OTHER`
  return base
}

export function formatTimestampRange(start?: number, end?: number): string | null {
  if (typeof start !== 'number' || Number.isNaN(start)) return null
  const fmt = (s: number) => {
    const m = Math.floor(s / 60)
    const sec = Math.floor(s % 60)
    const tenths = Math.floor((s % 1) * 10)
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}${tenths ? `.${tenths}` : ''}`
  }
  if (typeof end === 'number' && !Number.isNaN(end)) return `${fmt(start)}–${fmt(end)}`
  return fmt(start)
}

export function flattenTranscriptDocument(doc: TranscriptDocument): string {
  const ids = orderedSpeakerIds(doc.segments)
  if (doc.segments.length === 0) return ''
  return doc.segments
    .map((seg) => {
      const heading = speakerHeading(seg.speakerId, seg.speakerId ? doc.roleMap[seg.speakerId] : undefined, ids)
      const time = formatTimestampRange(seg.startTimeSeconds, seg.endTimeSeconds)
      const flag = seg.reviewFlag ? `\n[review: ${seg.reviewFlag}]` : ''
      return time ? `${heading}\n${time}\n${seg.text}${flag}` : `${heading}\n${seg.text}${flag}`
    })
    .join('\n\n')
}

export function serializeTranscriptDocument(doc: TranscriptDocument): string {
  return JSON.stringify(doc)
}

export function parseTranscriptDocument(raw: string | null | undefined): TranscriptDocument | null {
  if (!raw?.trim()) return null
  const trimmed = raw.trim()
  if (!trimmed.startsWith('{')) return null
  try {
    const parsed = JSON.parse(trimmed) as Partial<TranscriptDocument>
    if (parsed.format !== TRANSCRIPT_FORMAT || !Array.isArray(parsed.segments)) return null
    return {
      format: TRANSCRIPT_FORMAT,
      script: 'latin',
      diarizationAvailable: Boolean(parsed.diarizationAvailable),
      diarizationLimitation: typeof parsed.diarizationLimitation === 'string' ? parsed.diarizationLimitation : undefined,
      roleMap: parsed.roleMap && typeof parsed.roleMap === 'object' ? parsed.roleMap : {},
      segments: parsed.segments.map((seg) => ({
        speakerId: seg.speakerId ?? null,
        text: typeof seg.text === 'string' ? seg.text : '',
        startTimeSeconds: typeof seg.startTimeSeconds === 'number' ? seg.startTimeSeconds : undefined,
        endTimeSeconds: typeof seg.endTimeSeconds === 'number' ? seg.endTimeSeconds : undefined,
        reviewFlag: typeof seg.reviewFlag === 'string' ? seg.reviewFlag : undefined,
      })),
      languageCode: typeof parsed.languageCode === 'string' ? parsed.languageCode : undefined,
    }
  } catch {
    return null
  }
}

export function documentFromPlainText(
  text: string,
  extra?: { diarizationAvailable?: boolean; diarizationLimitation?: string; languageCode?: string },
): TranscriptDocument {
  const roman = romanizeIndic(text)
  return emptyTranscriptDocument({
    diarizationAvailable: extra?.diarizationAvailable ?? false,
    diarizationLimitation:
      extra?.diarizationLimitation ??
      'Speaker labels were not provided by the transcription service.',
    languageCode: extra?.languageCode,
    segments: roman.text
      ? [
          {
            speakerId: null,
            text: roman.text,
            reviewFlag: roman.reviewFlags.length ? roman.reviewFlags.join('; ') : undefined,
          },
        ]
      : [],
  })
}

export function coerceTranscriptDocument(raw: string | null | undefined): TranscriptDocument {
  const parsed = parseTranscriptDocument(raw)
  if (parsed) {
    return romanizeDocument(parsed)
  }
  return documentFromPlainText(raw || '')
}

export function romanizeDocument(doc: TranscriptDocument): TranscriptDocument {
  const segments = doc.segments.map((seg) => {
    const roman = romanizeIndic(seg.text)
    const flags = [seg.reviewFlag, ...roman.reviewFlags].filter(Boolean) as string[]
    return {
      ...seg,
      text: roman.text,
      reviewFlag: flags.length ? flags.join('; ') : undefined,
    }
  })
  return { ...doc, script: 'latin', segments }
}

export function assignSpeakerRole(doc: TranscriptDocument, speakerId: string, role: SpeakerRole): TranscriptDocument {
  return {
    ...doc,
    roleMap: { ...doc.roleMap, [speakerId]: role },
  }
}

export function updateSegmentText(doc: TranscriptDocument, index: number, text: string): TranscriptDocument {
  const roman = romanizeIndic(text)
  const segments = doc.segments.map((seg, i) =>
    i === index
      ? {
          ...seg,
          text: roman.text,
          reviewFlag: roman.reviewFlags.length ? roman.reviewFlags.join('; ') : seg.reviewFlag,
        }
      : seg,
  )
  return { ...doc, segments }
}

export function analysisTextFromStoredTranscript(raw: string): string {
  const doc = parseTranscriptDocument(raw)
  if (doc) return flattenTranscriptDocument(doc)
  return romanizeIndic(raw).text
}
