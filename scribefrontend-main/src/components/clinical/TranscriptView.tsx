'use client'

import {
  assignSpeakerRole,
  coerceTranscriptDocument,
  formatTimestampRange,
  orderedSpeakerIds,
  serializeTranscriptDocument,
  speakerHeading,
  updateSegmentText,
  type SpeakerRole,
  type TranscriptDocument,
} from '@/lib/transcript/document'

type Props = {
  transcript: string
  className?: string
  editable?: boolean
  onChange?: (next: string) => void
}

const ROLES: { value: SpeakerRole; label: string }[] = [
  { value: 'unassigned', label: 'Unassigned' },
  { value: 'patient', label: 'Patient' },
  { value: 'doctor', label: 'Doctor' },
  { value: 'other', label: 'Other' },
]

function emit(doc: TranscriptDocument, onChange?: (next: string) => void) {
  onChange?.(serializeTranscriptDocument(doc))
}

export default function TranscriptView({ transcript, className, editable, onChange }: Props) {
  const doc = coerceTranscriptDocument(transcript)
  const ids = orderedSpeakerIds(doc.segments)
  const limitation = !doc.diarizationAvailable
    ? doc.diarizationLimitation || 'Speaker labels were not provided by the transcription service.'
    : null

  if (!doc.segments.length) {
    return (
      <p className={className ?? 'text-sm text-inherit italic opacity-70'}>
        No transcript text is available.
      </p>
    )
  }

  return (
    <div className={className ?? 'space-y-3'}>
      <p className="text-[10px] font-semibold uppercase tracking-wider opacity-60">Roman script</p>
      {limitation && (
        <p className="text-[11px] leading-relaxed rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-amber-900">
          {limitation} Roles must be labelled by the doctor. Speaker changes were not invented from the text.
        </p>
      )}
      {doc.segments.map((seg, i) => {
        const heading = speakerHeading(seg.speakerId, seg.speakerId ? doc.roleMap[seg.speakerId] : undefined, ids)
        const time = formatTimestampRange(seg.startTimeSeconds, seg.endTimeSeconds)
        return (
          <div key={`${seg.speakerId ?? 'none'}-${i}`} className="space-y-1.5 rounded-lg border border-line bg-white p-3 shadow-[0_1px_2px_rgba(12,22,49,0.04)]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wide text-brand-700">{heading}</span>
              {time && <span className="font-mono text-[10px] text-muted">{time}</span>}
              {onChange && seg.speakerId && (
                <label className="ml-auto flex items-center gap-1 text-[10px] text-muted">
                  Role
                  <select
                    value={doc.roleMap[seg.speakerId] || 'unassigned'}
                    onChange={(e) =>
                      emit(assignSpeakerRole(doc, seg.speakerId as string, e.target.value as SpeakerRole), onChange)
                    }
                    className="rounded-md border border-line-strong bg-white px-1.5 py-0.5 text-[10px] text-ink-soft"
                  >
                    {ROLES.map((role) => (
                      <option key={role.value} value={role.value}>
                        {role.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {editable ? (
              <textarea
                value={seg.text}
                onChange={(e) => emit(updateSegmentText(doc, i, e.target.value), onChange)}
                rows={3}
                className="w-full rounded-md border border-line-strong bg-white p-2 text-xs leading-relaxed text-ink focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15"
              />
            ) : (
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink-soft">{seg.text}</p>
            )}
            {seg.reviewFlag && (
              <p className="text-[10px] font-medium text-amber-700">Flagged for review: {seg.reviewFlag}</p>
            )}
          </div>
        )
      })}
    </div>
  )
}
