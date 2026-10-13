import { buildContextText } from '@/features/summaries/services/consultation-analysis'

describe('buildContextText()', () => {
  it('returns empty string when no fields provided', () => {
    expect(buildContextText({})).toBe('')
  })

  it('includes patient age and gender', () => {
    const text = buildContextText({ context: { patientAge: 34, patientGender: 'male' } })
    expect(text).toContain('PATIENT:')
    expect(text).toContain('34y')
    expect(text).toContain('male')
  })

  it('includes only gender when age is missing', () => {
    const text = buildContextText({ context: { patientGender: 'female' } })
    expect(text).toContain('female')
    expect(text).not.toContain('null')
  })

  it('includes the transcript', () => {
    const text = buildContextText({ transcript: 'Patient has ear pain for 2 days.' })
    expect(text).toContain('CONSULTATION TRANSCRIPT:')
    expect(text).toContain('Patient has ear pain for 2 days.')
  })

  it('trims whitespace from the transcript', () => {
    const text = buildContextText({ transcript: '  ear pain  ' })
    expect(text).toContain('ear pain')
    expect(text).not.toContain('  ear pain  ')
  })

  it('skips transcript when it is blank', () => {
    const text = buildContextText({ transcript: '   ' })
    expect(text).not.toContain('CONSULTATION TRANSCRIPT:')
  })

  it('includes verified symptoms with region heading', () => {
    const text = buildContextText({
      verifiedSymptoms: [{
        region: 'ear',
        symptoms: [{
          symptom_id: 'ear_discharge',
          evidence: 'yellow discharge noted',
          details: { side: 'Right Ear', duration: '<1 week' },
        }],
      }],
    })
    expect(text).toContain('VERIFIED EAR HISTORY:')
    expect(text).toContain('ear discharge')
    expect(text).toContain('side: Right Ear')
    expect(text).toContain('"yellow discharge noted"')
  })

  it('skips regions with empty symptom arrays', () => {
    const text = buildContextText({
      verifiedSymptoms: [{ region: 'ear', symptoms: [] }],
    })
    expect(text).not.toContain('VERIFIED EAR HISTORY:')
  })

  it('excludes null detail values from the detail string', () => {
    const text = buildContextText({
      verifiedSymptoms: [{
        region: 'ear',
        symptoms: [{
          symptom_id: 'ear_pain',
          evidence: 'pain',
          details: { side: 'Left Ear', duration: null },
        }],
      }],
    })
    expect(text).toContain('side: Left Ear')
    expect(text).not.toContain('duration')
  })

  it('combines all fields in correct order', () => {
    const text = buildContextText({
      transcript: 'Patient complains of ear pain.',
      verifiedSymptoms: [{
        region: 'ear',
        symptoms: [{ symptom_id: 'ear_pain', evidence: 'ear pain', details: {} }],
      }],
      context: { patientAge: 45, patientGender: 'male' },
    })
    const patientIdx = text.indexOf('PATIENT:')
    const transcriptIdx = text.indexOf('CONSULTATION TRANSCRIPT:')
    const historyIdx = text.indexOf('VERIFIED EAR HISTORY:')
    expect(patientIdx).toBeLessThan(transcriptIdx)
    expect(transcriptIdx).toBeLessThan(historyIdx)
  })
})
