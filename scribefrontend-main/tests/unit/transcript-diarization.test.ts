import { parseProviderDiarization, SARVAM_REST_NO_DIARIZATION } from '@/lib/transcript/diarization'
import {
  analysisTextFromStoredTranscript,
  assignSpeakerRole,
  coerceTranscriptDocument,
  documentFromPlainText,
  flattenTranscriptDocument,
  serializeTranscriptDocument,
  updateSegmentText,
} from '@/lib/transcript/document'
import { resultFromSarvamJson } from '@/lib/ai/providers/sarvam/batch-stt'
import { STT_PROMPT } from '@/lib/ai/gemini-stt'
import { containsDevanagari } from '@/lib/transcript/romanize'

describe('provider diarization parsing', () => {
  it('preserves timestamped segments and speaker IDs from the provider', () => {
    const segments = parseProviderDiarization({
      diarized_transcript: {
        entries: [
          { transcript: 'मेरे कान में दर्द है', start_time_seconds: 0.01, end_time_seconds: 2.5, speaker_id: '0' },
          { transcript: 'Chalo, main dekh leta hoon.', start_time_seconds: 2.8, end_time_seconds: 6.1, speaker_id: '1' },
        ],
      },
    })
    expect(segments).toHaveLength(2)
    expect(segments?.[0].speakerId).toBe('0')
    expect(segments?.[1].speakerId).toBe('1')
    expect(segments?.[0].startTimeSeconds).toBe(0.01)
    expect(segments?.[1].endTimeSeconds).toBe(6.1)
  })

  it('does not invent Doctor/Patient from wording', () => {
    const segments = parseProviderDiarization({
      diarized_transcript: {
        entries: [
          { transcript: 'What is the pain like?', speaker_id: '0' },
          { transcript: 'It hurts at night.', speaker_id: '1' },
        ],
      },
    })
    expect(segments?.map((s) => s.speakerId)).toEqual(['0', '1'])
    const flat = flattenTranscriptDocument({
      format: 'medikiosk_transcript_v1',
      script: 'latin',
      diarizationAvailable: true,
      roleMap: {},
      segments: segments ?? [],
    })
    expect(flat).not.toMatch(/DOCTOR/)
    expect(flat).not.toMatch(/PATIENT/)
    expect(flat).toMatch(/SPEAKER 1/)
    expect(flat).toMatch(/SPEAKER 2/)
  })

  it('reports missing diarization instead of fabricating speaker labels', () => {
    const parsed = resultFromSarvamJson({ transcript: 'Mere kaan mein dard hai.' })
    expect(parsed.diarizationAvailable).toBe(false)
    expect(parsed.diarizationLimitation).toBe(SARVAM_REST_NO_DIARIZATION)
    expect(parsed.segments.every((s) => s.speakerId == null)).toBe(true)
  })
})

describe('transcript document edits', () => {
  it('lets the doctor edit transcript text and speaker roles', () => {
    let doc = coerceTranscriptDocument(
      serializeTranscriptDocument({
        format: 'medikiosk_transcript_v1',
        script: 'latin',
        diarizationAvailable: true,
        roleMap: { '0': 'unassigned', '1': 'unassigned' },
        segments: [
          { speakerId: '0', text: 'Mere kaan mein dard hai.', startTimeSeconds: 0, endTimeSeconds: 2 },
          { speakerId: '1', text: 'Chalo main dekh leta hoon.', startTimeSeconds: 2.5, endTimeSeconds: 5 },
        ],
      }),
    )
    doc = assignSpeakerRole(doc, '0', 'patient')
    doc = assignSpeakerRole(doc, '1', 'doctor')
    doc = updateSegmentText(doc, 0, 'Mere kaan se khoon nikal raha hai.')
    const flat = flattenTranscriptDocument(doc)
    expect(flat).toContain('SPEAKER 1 — PATIENT')
    expect(flat).toContain('SPEAKER 2 — DOCTOR')
    expect(flat).toContain('Mere kaan se khoon nikal raha hai.')
    expect(doc.roleMap['0']).toBe('patient')
  })

  it('user-facing stored transcript contains no Devanagari', () => {
    const doc = documentFromPlainText('डॉक्टर, मेरे कान से बहुत दिन से खून निकल रहा है')
    const stored = serializeTranscriptDocument(doc)
    const display = flattenTranscriptDocument(doc)
    expect(containsDevanagari(stored)).toBe(false)
    expect(containsDevanagari(display)).toBe(false)
    expect(display.toLowerCase()).not.toMatch(/blood is coming/)
  })
})

describe('clinical notes stay separate from transcript', () => {
  it('analysis flattening does not invent a diagnosis', () => {
    const stored = serializeTranscriptDocument(
      documentFromPlainText('Mere kaan mein dard hai.'),
    )
    expect(analysisTextFromStoredTranscript(stored)).toContain('Mere kaan mein dard hai.')
    expect(analysisTextFromStoredTranscript(stored)).not.toMatch(/otitis/i)
  })
})

describe('Gemini STT prompt', () => {
  it('requires transliteration and forbids guessed Doctor/Patient labels', () => {
    expect(STT_PROMPT).toMatch(/transliteration/i)
    expect(STT_PROMPT).not.toMatch(/Label turns as "Doctor:"/)
    expect(STT_PROMPT).toMatch(/Do not assign Doctor or Patient labels/)
  })
})
