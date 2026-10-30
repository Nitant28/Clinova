/**
 * Label: mocked integration. POST /api/consultations/[id]/report/draft — consent gate, transcript
 * requirement, locked records, and grounding of the model output. LLM mocked.
 */
const guard = jest.fn()
const complete = jest.fn()
const audit = jest.fn(async () => undefined)
let consultation: Record<string, unknown>

jest.mock('@/lib/security/auth', () => ({
  getAuthorizedClinicContext: jest.fn(async () => ({ userId: 'doc-a', clinicId: 'clinic-a' })),
  verifyConsultationAccess: jest.fn(async () => consultation),
}))
jest.mock('@/lib/security/api-consent-guard', () => ({ guardAiConsent: (...args: unknown[]) => guard(...args) }))
jest.mock('@/lib/security/audit', () => ({ logAudit: (...args: unknown[]) => audit(...(args as [])) }))
jest.mock('@/lib/ai/json-llm', () => {
  class LlmError extends Error {
    constructor(readonly code: string, message: string) {
      super(message)
    }
  }
  return { LlmError, completeJsonDetailed: (...args: unknown[]) => complete(...args) }
})

import { NextResponse } from 'next/server'
import { POST } from '@/app/api/consultations/[id]/report/draft/route'
import { serializeTranscriptDocument, emptyTranscriptDocument } from '@/lib/transcript/document'

const params = { params: { id: 'c1' } }
const call = () => POST(new Request('http://localhost', { method: 'POST' }), params)

const transcript = serializeTranscriptDocument(
  emptyTranscriptDocument({
    diarizationAvailable: true,
    roleMap: { s1: 'doctor', s2: 'patient' },
    segments: [
      { speakerId: 's1', text: 'Kya takleef hai?' },
      { speakerId: 's2', text: 'Paanch din se khansi hai.' },
      { speakerId: 's1', text: 'Ek hafte baad dikhana.' },
    ],
  }),
)

beforeEach(() => {
  jest.clearAllMocks()
  consultation = { id: 'c1', patient_id: 'p1', status: 'PROCESSING', transcript_text: transcript }
  guard.mockImplementation(async () => ({
    ok: true,
    supabase: {},
    userId: 'doc-a',
    patient: { id: 'p1', chief_complaint: 'Cough; Ear pain', reported_medications: 'Crocin', known_allergies: null },
    consultation,
  }))
  complete.mockResolvedValue({
    provider: 'gemini',
    model: 'gemini-test',
    ms: 10,
    data: {
      chief_complaints: [
        { text: 'Cough for 5 days', evidence: 'Paanch din se khansi hai' },
        { text: 'Fever', evidence: 'bukhar hai' },
      ],
      diagnoses: [],
      prescriptions: [],
      follow_up: { text: 'Review after 1 week', evidence: 'Ek hafte baad dikhana' },
    },
  })
})

it('returns a grounded draft and audits the AI call without patient content', async () => {
  const res = await call()
  expect(res.status).toBe(200)
  const json = await res.json()
  expect(json.report.chief_complaints.map((c: { text: string; source: string }) => [c.text, c.source])).toEqual([
    ['Cough for 5 days', 'transcript'],
    ['Ear pain', 'intake'],
  ])
  expect(json.report.current_medications[0]).toMatchObject({ text: 'Crocin', source: 'intake' })
  expect(json.report.follow_up.text).toBe('Review after 1 week')
  expect(json.report.draft).toMatchObject({ status: 'ai', model: 'gemini-test' })
  expect(json.dropped_ungrounded).toBe(1)
  expect(JSON.stringify(audit.mock.calls)).not.toContain('khansi')
})

it('requires AI consent', async () => {
  guard.mockResolvedValueOnce({ ok: false, response: NextResponse.json({ code: 'consent_required' }, { status: 403 }) })
  expect((await call()).status).toBe(403)
  expect(complete).not.toHaveBeenCalled()
})

it('needs a saved transcript and refuses signed records', async () => {
  consultation.transcript_text = null
  expect((await call()).status).toBe(422)
  consultation.transcript_text = transcript
  consultation.status = 'COMPLETED'
  expect((await call()).status).toBe(409)
  expect(complete).not.toHaveBeenCalled()
})

it('reports provider failure instead of an empty draft', async () => {
  complete.mockRejectedValueOnce(new Error('boom'))
  const res = await call()
  expect(res.status).toBe(503)
  expect((await res.json()).code).toBe('llm_unavailable')
})
