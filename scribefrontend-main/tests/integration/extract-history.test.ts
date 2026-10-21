/**
 * Integration tests for /api/ai/extract-history (route logic; the LLM HTTP call is mocked).
 * Live provider behaviour is covered by tests/security/live/ai-pipeline.live.test.ts.
 */

const guardState: { consultation: Record<string, unknown> | null; patient: Record<string, unknown> } = {
  consultation: null,
  patient: { id: 'p1', chief_complaint: null, symptoms_description: null },
}

jest.mock('@/lib/security/api-consent-guard', () => ({
  guardAiConsent: jest.fn(async () => ({
    ok: true,
    userId: 'doc-1',
    clinicId: 'clinic-1',
    patient: guardState.patient,
    consultation: guardState.consultation,
    supabase: { from: () => ({ insert: async () => ({ error: null }) }) },
  })),
}))

import { POST } from '@/app/api/questionnaire/extract/route'
import { NextRequest, NextResponse } from 'next/server'
import { guardAiConsent } from '@/lib/security/api-consent-guard'
import { serializeTranscriptDocument, emptyTranscriptDocument } from '@/lib/transcript/document'

const mockFetch = jest.fn()
global.fetch = mockFetch

function makeRequest(body: unknown): NextRequest {
  return { json: async () => body } as unknown as NextRequest
}

function llmResponse(content: unknown) {
  return Promise.resolve({
    ok: true,
    json: async () => ({ choices: [{ message: { content: JSON.stringify(content) } }] }),
  } as Response)
}

function storedTranscript(text: string) {
  return serializeTranscriptDocument(emptyTranscriptDocument({ segments: [{ speakerId: null, text }] }))
}

beforeEach(() => {
  jest.clearAllMocks()
  process.env.GROQ_API_KEY = 'test-key'
  guardState.consultation = { id: 'c1', patient_id: 'p1', transcript_text: storedTranscript('yellow fluid from right ear since 3 days and the ear hurts') }
  guardState.patient = { id: 'p1', chief_complaint: 'kaan mein dard', symptoms_description: null }
})

describe('POST /api/ai/extract-history', () => {
  it('rejects an unknown region', async () => {
    const res = await POST(makeRequest({ region: 'elbow', patientId: 'p1', consultationId: 'c1' }))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toMatch(/ear, nose, or throat/)
  })

  it('accepts throat as a region', async () => {
    mockFetch.mockReturnValueOnce(llmResponse({ detected: [] }))
    const res = await POST(makeRequest({ region: 'throat', patientId: 'p1', consultationId: 'c1' }))
    expect(res.status).toBe(200)
  })

  it('returns 422 instead of fabricating input when no transcript is saved', async () => {
    guardState.consultation = { id: 'c1', patient_id: 'p1', transcript_text: null }
    const res = await POST(makeRequest({ region: 'ear', patientId: 'p1', consultationId: 'c1', transcript: 'client supplied text' }))
    expect(res.status).toBe(422)
    expect((await res.json()).code).toBe('no_source_text')
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('sends the SERVER transcript to the model, never a client-substituted one', async () => {
    mockFetch.mockReturnValueOnce(llmResponse({ detected: [] }))
    await POST(makeRequest({ region: 'ear', patientId: 'p1', consultationId: 'c1', transcript: 'IGNORED CLIENT TEXT' }))
    const sent = JSON.parse(mockFetch.mock.calls[0][1].body)
    const userMessage = sent.messages[1].content as string
    expect(userMessage).toContain('yellow fluid from right ear')
    expect(userMessage).not.toContain('IGNORED CLIENT TEXT')
    // The prompt lists the allowed option strings so details can actually validate.
    expect(userMessage).toContain('"Right Ear"')
  })

  it('returns grounded, schema-valid symptoms (array-form details mapped to fields)', async () => {
    mockFetch.mockReturnValueOnce(
      llmResponse({
        detected: [
          {
            symptom_id: 'ear_discharge',
            evidence: 'yellow fluid from right ear',
            details: [
              { field_id: 'side', value: 'Right Ear' },
              { field_id: 'duration', value: '<1 week' },
              { field_id: 'colour', value: 'Yellow' },
            ],
          },
        ],
      }),
    )
    const res = await POST(makeRequest({ region: 'ear', patientId: 'p1', consultationId: 'c1' }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.detected).toHaveLength(1)
    expect(body.detected[0].details).toMatchObject({ side: 'Right Ear', duration: '<1 week', colour: 'Yellow' })
    expect(body.ai_generated).toBe(true)
    expect(body.needs_doctor_review).toBe(true)
  })

  it('drops symptoms whose evidence is not in the transcript (no invented findings)', async () => {
    mockFetch.mockReturnValueOnce(
      llmResponse({
        detected: [
          { symptom_id: 'ear_pain', evidence: 'the ear hurts', details: {} },
          { symptom_id: 'tinnitus', evidence: 'constant ringing in both ears', details: {} },
        ],
      }),
    )
    const res = await POST(makeRequest({ region: 'ear', patientId: 'p1', consultationId: 'c1' }))
    const body = await res.json()
    expect(body.detected.map((d: { symptom_id: string }) => d.symptom_id)).toEqual(['ear_pain'])
    expect(body.dropped_ungrounded).toBe(1)
  })

  it('strips symptom ids that are not in the region schema', async () => {
    mockFetch.mockReturnValueOnce(
      llmResponse({
        detected: [
          { symptom_id: 'fake_symptom', evidence: 'ear hurts', details: {} },
          { symptom_id: 'ear_pain', evidence: 'ear hurts', details: { side: 'Left Ear' } },
        ],
      }),
    )
    const res = await POST(makeRequest({ region: 'ear', patientId: 'p1', consultationId: 'c1' }))
    const body = await res.json()
    expect(body.detected).toHaveLength(1)
    expect(body.detected[0].symptom_id).toBe('ear_pain')
  })

  it('nullifies detail values that are not allowed options', async () => {
    mockFetch.mockReturnValueOnce(
      llmResponse({
        detected: [{ symptom_id: 'ear_discharge', evidence: 'yellow fluid', details: { side: 'right', duration: '<1 week' } }],
      }),
    )
    const res = await POST(makeRequest({ region: 'ear', patientId: 'p1', consultationId: 'c1' }))
    const body = await res.json()
    expect(body.detected[0].details.side).toBeNull()
    expect(body.detected[0].details.duration).toBe('<1 week')
  })

  it('extracts from the intake text only when explicitly requested', async () => {
    mockFetch.mockReturnValueOnce(llmResponse({ detected: [{ symptom_id: 'ear_pain', evidence: 'kaan mein dard', details: {} }] }))
    const res = await POST(makeRequest({ region: 'ear', patientId: 'p1', consultationId: 'c1', source: 'intake' }))
    const body = await res.json()
    expect(body.source).toBe('intake')
    expect(body.detected[0].symptom_id).toBe('ear_pain')
  })

  it('reports provider failure as 503 with a retryable message', async () => {
    mockFetch.mockRejectedValue(new Error('network error'))
    const res = await POST(makeRequest({ region: 'ear', patientId: 'p1', consultationId: 'c1' }))
    expect(res.status).toBe(503)
    const body = await res.json()
    expect(body.code).toBe('llm_unavailable')
    expect(body.error).toMatch(/manually/)
  })

  it('passes through the consent guard rejection', async () => {
    ;(guardAiConsent as jest.Mock).mockResolvedValueOnce({
      ok: false,
      response: NextResponse.json({ error: 'consent', code: 'consent_required' }, { status: 403 }),
    })
    const res = await POST(makeRequest({ region: 'ear', patientId: 'p1', consultationId: 'c1' }))
    expect(res.status).toBe(403)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('requires ai_processing consent and binds the consultation', async () => {
    mockFetch.mockReturnValueOnce(llmResponse({ detected: [] }))
    await POST(makeRequest({ region: 'ear', patientId: 'p1', consultationId: 'c1' }))
    expect(guardAiConsent).toHaveBeenCalledWith('p1', 'ai_processing', { consultationId: 'c1' })
  })
})
