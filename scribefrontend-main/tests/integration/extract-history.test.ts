/**
 * Smoke tests for /api/ai/extract-history
 * Groq is mocked — these tests verify route logic, not LLM quality.
 */

// Mock the server-side consent gate so route logic can be tested without
// Supabase cookie/session machinery (consent enforcement is covered separately).
jest.mock('@/lib/security/api-consent-guard', () => ({
  guardAiConsent: jest.fn(async () => ({
    ok: true,
    userId: 'doc-1',
    supabase: { from: () => ({ insert: async () => ({ error: null }) }) },
  })),
}))

import { POST } from '@/app/api/questionnaire/extract/route'
import { NextRequest } from 'next/server'

// Mock global fetch to simulate the Groq API
const mockFetch = jest.fn()
global.fetch = mockFetch

function makeRequest(body: unknown): NextRequest {
  return { json: async () => body } as unknown as NextRequest
}

function groqResponse(content: string) {
  return Promise.resolve({
    ok: true,
    json: async () => ({ choices: [{ message: { content } }] }),
  } as Response)
}

beforeEach(() => {
  jest.clearAllMocks()
  process.env.GROQ_API_KEY = 'test-key'
})

describe('POST /api/ai/extract-history — smoke', () => {
  it('returns 400 when transcript is missing', async () => {
    const res = await POST(makeRequest({ region: 'ear' }))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/required/)
  })

  it('returns 400 when region is missing', async () => {
    const res = await POST(makeRequest({ transcript: 'patient has ear pain' }))
    expect(res.status).toBe(400)
  })

  it('returns 400 for an unknown region', async () => {
    const res = await POST(makeRequest({ transcript: 'pain', region: 'elbow' }))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/Unknown region/)
  })

  it('returns { detected: [] } when LLM returns no symptoms', async () => {
    mockFetch.mockReturnValueOnce(groqResponse(JSON.stringify({ detected: [] })))
    const res = await POST(makeRequest({ transcript: 'no complaints', region: 'ear' }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.detected).toEqual([])
  })

  it('returns validated symptoms when LLM returns valid data', async () => {
    const llmOutput = JSON.stringify({
      detected: [{
        symptom_id: 'ear_discharge',
        evidence: 'yellow fluid from right ear',
        details: { side: 'Right Ear', duration: '<1 week', type: null },
      }],
    })
    mockFetch.mockReturnValueOnce(groqResponse(llmOutput))

    const res = await POST(makeRequest({ transcript: 'yellow fluid from right ear', region: 'ear' }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.detected).toHaveLength(1)
    expect(body.detected[0].symptom_id).toBe('ear_discharge')
    expect(body.detected[0].details.side).toBe('Right Ear')
  })

  it('strips out invalid symptom ids returned by the LLM', async () => {
    const llmOutput = JSON.stringify({
      detected: [
        { symptom_id: 'fake_symptom', evidence: 'none', details: {} },
        { symptom_id: 'ear_pain', evidence: 'ear hurts', details: { side: 'Left Ear', duration: '<1 week' } },
      ],
    })
    mockFetch.mockReturnValueOnce(groqResponse(llmOutput))

    const res = await POST(makeRequest({ transcript: 'ear hurts', region: 'ear' }))
    const body = await res.json()
    expect(body.detected).toHaveLength(1)
    expect(body.detected[0].symptom_id).toBe('ear_pain')
  })

  it('nullifies detail values not in the allowed options', async () => {
    const llmOutput = JSON.stringify({
      detected: [{
        symptom_id: 'ear_discharge',
        evidence: 'discharge',
        details: { side: 'Wrong Side', duration: '<1 week' },
      }],
    })
    mockFetch.mockReturnValueOnce(groqResponse(llmOutput))

    const res = await POST(makeRequest({ transcript: 'discharge', region: 'ear' }))
    const body = await res.json()
    expect(body.detected[0].details.side).toBeNull()
    expect(body.detected[0].details.duration).toBe('<1 week')
  })

  it('returns 503 when Groq API call fails', async () => {
    mockFetch.mockRejectedValue(new Error('network error'))
    const res = await POST(makeRequest({ transcript: 'ear pain', region: 'ear' }))
    expect(res.status).toBe(503)
    const body = await res.json()
    expect(typeof body.error).toBe('string')
    expect(body.error.length).toBeGreaterThan(0)
  })
})
