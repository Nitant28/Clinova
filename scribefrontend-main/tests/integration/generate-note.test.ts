/**
 * Smoke tests for /api/ai/generate-note
 * No LLM involved — note generation is fully deterministic.
 */

jest.mock('@/lib/security/auth', () => ({
  getAuthorizedClinicContext: jest.fn(async () => ({ userId: 'doc-1', clinicId: 'clinic-1', role: 'doctor' })),
}))

import { POST } from '@/app/api/summaries/history-note/route'
import { NextRequest } from 'next/server'

function makeRequest(body: unknown): NextRequest {
  return { json: async () => body } as unknown as NextRequest
}

describe('POST /api/ai/generate-note — smoke', () => {
  it('returns 400 when region is missing', async () => {
    const res = await POST(makeRequest({ verified: [] }))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/region/)
  })

  it('returns 400 for an unknown region', async () => {
    const res = await POST(makeRequest({ verified: [], region: 'elbow' }))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/Unknown region/)
  })

  it('returns 400 when verified is not an array', async () => {
    const res = await POST(makeRequest({ region: 'ear', verified: 'bad' }))
    expect(res.status).toBe(400)
  })

  it('returns a note string for valid input with no symptoms', async () => {
    const res = await POST(makeRequest({ region: 'ear', verified: [] }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(typeof body.note).toBe('string')
    expect(body.note.length).toBeGreaterThan(0)
    expect(body.note).toContain('CHIEF COMPLAINTS — EAR')
  })

  it('returns a note containing the symptom label', async () => {
    const res = await POST(makeRequest({
      region: 'ear',
      verified: [{ symptom_id: 'ear_discharge', details: { side: 'Right Ear', duration: '<1 week' } }],
    }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.note).toContain('Ear Discharge')
    expect(body.note).toContain('Right Ear')
    expect(body.note).toContain('<1 week')
  })

  it('generates a nose note correctly', async () => {
    const res = await POST(makeRequest({
      region: 'nose',
      verified: [{ symptom_id: 'nasal_discharge', details: { duration: '>3 months', character: 'Purulent' } }],
    }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.note).toContain('CHIEF COMPLAINTS — NOSE')
    expect(body.note).toContain('Nasal Discharge')
    expect(body.note).toContain('Purulent')
  })

  it('note contains a divider line', async () => {
    const res = await POST(makeRequest({ region: 'ear', verified: [] }))
    const body = await res.json()
    expect(body.note).toContain('─'.repeat(44))
  })
})
