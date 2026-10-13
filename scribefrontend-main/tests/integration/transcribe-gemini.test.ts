/**
 * Smoke tests for Gemini STT helper used by /api/voice/transcribe.
 * The Gemini SDK is mocked — these tests verify mapping, not model quality.
 */

const mockGenerateContent = jest.fn()
const mockGetGenerativeModel = jest.fn(() => ({ generateContent: mockGenerateContent }))
jest.mock('@google/generative-ai', () => ({
  GoogleGenerativeAI: jest.fn().mockImplementation(() => ({
    getGenerativeModel: mockGetGenerativeModel,
  })),
}))

import { transcribeAudioWithGemini, normalizeTranscript } from '@/lib/ai/gemini-stt'

function geminiResponse(text: string) {
  return Promise.resolve({ response: { text: () => text } })
}

beforeEach(() => {
  jest.clearAllMocks()
  process.env.GEMINI_API_KEY = 'test-key'
})

describe('transcribeAudioWithGemini', () => {
  it('returns transcript text from Gemini', async () => {
    mockGenerateContent.mockResolvedValueOnce(geminiResponse('How long has this lasted?\nTwo weeks.'))
    const result = await transcribeAudioWithGemini({
      base64: 'AAAA',
      mimeType: 'audio/webm',
      languageCode: 'en-IN',
    })
    expect(result.text).toContain('Two weeks')
    expect(result.model).toBeTruthy()
  })

  it('throws when GEMINI_API_KEY is missing', async () => {
    delete process.env.GEMINI_API_KEY
    delete process.env.GOOGLE_API_KEY
    await expect(
      transcribeAudioWithGemini({ base64: 'AAAA', mimeType: 'audio/webm' }),
    ).rejects.toThrow(/GEMINI_API_KEY/)
  })
})

describe('normalizeTranscript used after STT', () => {
  it('strips fences from model output', () => {
    expect(normalizeTranscript('```\nMere kaan mein dard hai\n```')).toBe('Mere kaan mein dard hai')
  })
})
