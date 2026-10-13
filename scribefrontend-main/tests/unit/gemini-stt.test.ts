import { normalizeTranscript } from '@/lib/ai/gemini-stt'

describe('normalizeTranscript', () => {
  it('strips markdown fences', () => {
    expect(normalizeTranscript('```\nDoctor: hello\n```')).toBe('Doctor: hello')
  })

  it('trims whitespace', () => {
    expect(normalizeTranscript('  Patient: ear pain  \n')).toBe('Patient: ear pain')
  })
})
