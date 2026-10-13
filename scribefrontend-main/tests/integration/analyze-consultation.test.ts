/**
 * Smoke tests for /api/ai/analyze-consultation
 * Gemini SDK is mocked — these tests verify route logic, not LLM quality.
 */

// Mock @google/generative-ai before importing the route
const mockGenerateContent = jest.fn()
const mockGetGenerativeModel = jest.fn(() => ({ generateContent: mockGenerateContent }))
jest.mock('@google/generative-ai', () => ({
  GoogleGenerativeAI: jest.fn().mockImplementation(() => ({
    getGenerativeModel: mockGetGenerativeModel,
  })),
  Part: {},
}))

// Mock the server-side consent gate (consent enforcement covered separately).
jest.mock('@/lib/security/api-consent-guard', () => ({
  guardAiConsent: jest.fn(async () => ({
    ok: true,
    userId: 'doc-1',
    supabase: { from: () => ({ insert: async () => ({ error: null }) }) },
  })),
}))

import { POST } from '@/app/api/summaries/analyze/route'
import { NextRequest } from 'next/server'

function makeRequest(body: unknown): NextRequest {
  return { json: async () => body } as unknown as NextRequest
}

function geminiResponse(text: string) {
  return Promise.resolve({ response: { text: () => text } })
}

beforeEach(() => {
  jest.clearAllMocks()
  process.env.GEMINI_API_KEY = 'test-key'
})

describe('POST /api/ai/analyze-consultation — smoke', () => {
  it('returns 400 when both transcript and verifiedSymptoms are absent', async () => {
    const res = await POST(makeRequest({}))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/required/)
  })

  it('returns 400 when transcript is blank and verifiedSymptoms is empty', async () => {
    const res = await POST(makeRequest({ transcript: '  ', verifiedSymptoms: [] }))
    expect(res.status).toBe(400)
  })

  it('calls Gemini and returns { analysis } on success', async () => {
    mockGenerateContent.mockResolvedValueOnce(geminiResponse('## Summary\nPatient has ear infection.'))

    const res = await POST(makeRequest({
      transcript: 'patient has ear pain',
      verifiedSymptoms: [],
      context: { patientAge: 30, patientGender: 'male' },
    }))

    expect(res.status).toBe(200)
    const body = await res.json()
    expect(typeof body.analysis).toBe('string')
    expect(body.analysis).toContain('## Summary')
    expect(mockGenerateContent).toHaveBeenCalledTimes(1)
  })

  it('passes images as inline parts to Gemini when provided', async () => {
    mockGenerateContent.mockResolvedValueOnce(geminiResponse('## Summary\nOtitis media confirmed.'))

    await POST(makeRequest({
      transcript: 'ear discharge',
      verifiedSymptoms: [],
      images: [{ base64: 'abc123', mimeType: 'image/jpeg' }],
    }))

    const callArgs = mockGenerateContent.mock.calls[0][0]
    const parts = callArgs.contents[0].parts
    const imagePart = parts.find((p: any) => p.inlineData)
    expect(imagePart).toBeDefined()
    expect(imagePart.inlineData.data).toBe('abc123')
    expect(imagePart.inlineData.mimeType).toBe('image/jpeg')
  })

  it('retries once on failure then returns 500', async () => {
    mockGenerateContent.mockRejectedValue(new Error('API error'))

    const res = await POST(makeRequest({ transcript: 'ear pain', verifiedSymptoms: [] }))
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('analysis unavailable')
    expect(mockGenerateContent).toHaveBeenCalledTimes(2) // 2 attempts
  })

  it('returns 500 when GEMINI_API_KEY is not set', async () => {
    delete process.env.GEMINI_API_KEY
    mockGenerateContent.mockRejectedValue(new Error('GEMINI_API_KEY not set'))

    const res = await POST(makeRequest({ transcript: 'ear pain', verifiedSymptoms: [] }))
    expect(res.status).toBe(500)
  })

  it('accepts verifiedSymptoms alone (without transcript) as valid input', async () => {
    mockGenerateContent.mockResolvedValueOnce(geminiResponse('## Summary\nHistory reviewed.'))

    const res = await POST(makeRequest({
      verifiedSymptoms: [{
        region: 'ear',
        symptoms: [{ symptom_id: 'ear_pain', evidence: 'ache', details: {} }],
      }],
    }))
    expect(res.status).toBe(200)
  })
})
