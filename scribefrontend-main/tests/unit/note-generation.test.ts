import { buildHistoryNote } from '@/features/summaries/services/note-generation'

const DIVIDER = '─'.repeat(44)

describe('buildHistoryNote()', () => {
  it('produces a note with the EAR region header', () => {
    const note = buildHistoryNote('ear', [])
    expect(note).toContain('CHIEF COMPLAINTS — EAR')
    expect(note).toContain(DIVIDER)
  })

  it('produces "No complaints recorded." for an empty verified array', () => {
    const note = buildHistoryNote('ear', [])
    expect(note).toContain('No complaints recorded.')
  })

  it('includes the symptom label for a valid symptom id', () => {
    const verified = [{ symptom_id: 'ear_discharge', details: {} }]
    const note = buildHistoryNote('ear', verified)
    expect(note).toContain('Ear Discharge')
  })

  it('includes detail field labels and values', () => {
    const verified = [{
      symptom_id: 'ear_discharge',
      details: { side: 'Right Ear', duration: '<1 week' },
    }]
    const note = buildHistoryNote('ear', verified)
    expect(note).toContain('Right Ear')
    expect(note).toContain('<1 week')
  })

  it('skips null detail values', () => {
    const verified = [{
      symptom_id: 'ear_discharge',
      details: { side: null, duration: '<1 week' },
    }]
    const note = buildHistoryNote('ear', verified)
    // null side should not appear
    expect(note).not.toContain('null')
    expect(note).toContain('<1 week')
  })

  it('numbers multiple symptoms sequentially', () => {
    const verified = [
      { symptom_id: 'ear_discharge', details: {} },
      { symptom_id: 'ear_pain', details: {} },
    ]
    const note = buildHistoryNote('ear', verified)
    expect(note).toContain('1. Ear Discharge')
    expect(note).toContain('2. Ear Pain')
  })

  it('silently skips a symptom_id not in the schema', () => {
    const verified = [
      { symptom_id: 'nonexistent_symptom', details: {} },
      { symptom_id: 'ear_pain', details: {} },
    ]
    const note = buildHistoryNote('ear', verified)
    expect(note).not.toContain('nonexistent')
    expect(note).toContain('Ear Pain')
  })

  it('works for the nose region', () => {
    const verified = [{
      symptom_id: 'nasal_discharge',
      details: { duration: '>3 months', character: 'Purulent' },
    }]
    const note = buildHistoryNote('nose', verified)
    expect(note).toContain('CHIEF COMPLAINTS — NOSE')
    expect(note).toContain('Nasal Discharge')
    expect(note).toContain('Purulent')
  })
})
