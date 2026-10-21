/**
 * Label: mocked adapter tests.
 * These prove error mapping, transliteration, and speaker-label honesty.
 * They do NOT prove that a live Sarvam/Gemini call transcribes speech.
 */
import { interpretSarvamError } from '@/lib/ai/providers/sarvam/stt'
import { resultFromSarvamJson } from '@/lib/ai/providers/sarvam/batch-stt'
import { romanizeDocument, documentFromPlainText } from '@/lib/transcript/document'
import { containsDevanagari, romanizeIndic } from '@/lib/transcript/romanize'
import { GEMINI_NO_DIARIZATION, SARVAM_REST_NO_DIARIZATION } from '@/lib/transcript/diarization'

describe('Sarvam adapter failure mapping (mocked)', () => {
  it('maps 401/403 to auth failure without embedding the key', () => {
    const err = interpretSarvamError(401, 'forbidden')
    expect(err.message).toMatch(/^SARVAM_AUTH_FAILED/)
    expect(err.message).not.toMatch(/sk-|api-subscription-key/i)
  })

  it('maps 429 to rate limit', () => {
    expect(interpretSarvamError(429, '').message).toMatch(/^SARVAM_RATE_LIMIT/)
  })

  it('maps 415 to unsupported format', () => {
    expect(interpretSarvamError(415, '').message).toMatch(/^SARVAM_UNSUPPORTED_FORMAT/)
  })
})

describe('transliteration vs translation (deterministic, not a live provider call)', () => {
  it('romanizes Hindi Devanagari without substituting an English translation', () => {
    const roman = romanizeIndic('कान')
    expect(containsDevanagari(roman.text)).toBe(false)
    expect(roman.text.toLowerCase()).not.toBe('ear')
    expect(roman.text.toLowerCase()).toMatch(/k/)
  })

  it('leaves English text unchanged', () => {
    const roman = romanizeIndic('The tympanic membrane is intact.')
    expect(roman.text).toContain('The tympanic membrane is intact.')
  })

  it('Gemini-shaped plain text is romanized and marked as non-diarized', () => {
    const doc = romanizeDocument(
      documentFromPlainText('कान में दर्द', {
        diarizationAvailable: false,
        diarizationLimitation: GEMINI_NO_DIARIZATION,
      }),
    )
    expect(containsDevanagari(doc.segments.map((s) => s.text).join(' '))).toBe(false)
    expect(doc.diarizationAvailable).toBe(false)
    expect(doc.diarizationLimitation).toBe(GEMINI_NO_DIARIZATION)
    expect(doc.segments.every((s) => s.speakerId == null)).toBe(true)
  })
})

describe('speaker labels from provider JSON (mocked shape)', () => {
  it('REST-shaped transcript has no speaker ids', () => {
    const parsed = resultFromSarvamJson({ transcript: 'Mere kaan mein dard hai.' })
    expect(parsed.diarizationAvailable).toBe(false)
    expect(parsed.diarizationLimitation).toBe(SARVAM_REST_NO_DIARIZATION)
    expect(parsed.segments.every((s) => s.speakerId == null)).toBe(true)
  })

  it('batch-shaped diarization keeps provider speaker ids only', () => {
    const parsed = resultFromSarvamJson({
      transcript: 'hello',
      diarized_transcript: {
        entries: [
          { transcript: 'Mere kaan mein dard hai.', speaker_id: '0' },
          { transcript: 'Let me examine you.', speaker_id: '1' },
        ],
      },
    })
    expect(parsed.diarizationAvailable).toBe(true)
    expect(parsed.segments.map((s) => s.speakerId)).toEqual(['0', '1'])
    expect(parsed.segments.map((s) => s.text).join(' ')).not.toMatch(/\bDOCTOR\b/)
    expect(parsed.segments.map((s) => s.text).join(' ')).not.toMatch(/\bPATIENT\b/)
  })
})
