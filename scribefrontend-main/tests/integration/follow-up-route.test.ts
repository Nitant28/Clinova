/**
 * Label: mocked integration. Route logic for /api/consultations/[id]/follow-up with an in-memory DB
 * and a mocked LLM HTTP call. Live model behaviour: tests/security/live/ai-pipeline.live.test.ts.
 */
import { FakeDb } from '../helpers/fake-supabase'
import { serializeTranscriptDocument, emptyTranscriptDocument } from '@/lib/transcript/document'

const db = new FakeDb()
const ctx = { userId: 'doc-a', clinicId: 'clinic-a', role: 'doctor' }
let consentGranted = true

jest.mock('@/lib/db/supabase/server', () => ({ createClient: jest.fn(async () => db.client()) }))
jest.mock('@/lib/security/auth', () => ({
  getAuthorizedClinicContext: jest.fn(async () => ctx),
  verifyConsultationAccess: jest.fn(async (clinicId: string, id: string) => {
    const row = db.table('consultations').find((c) => c.id === id && c.clinic_id === clinicId)
    if (!row) throw new Error('Forbidden: Consultation not found in this clinic')
    return { ...row }
  }),
}))
jest.mock('@/lib/security/api-consent-guard', () => ({
  guardAiConsent: jest.fn(async (patientId: string, _purpose: string, opts: { consultationId?: string }) => {
    const { NextResponse } = jest.requireActual('next/server')
    if (!consentGranted) return { ok: false, response: NextResponse.json({ error: 'consent', code: 'consent_required' }, { status: 403 }) }
    const consultation = db.table('consultations').find((c) => c.id === opts.consultationId && c.clinic_id === ctx.clinicId)
    if (!consultation) return { ok: false, response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
    return {
      ok: true,
      userId: ctx.userId,
      clinicId: ctx.clinicId,
      supabase: db.client(),
      patient: { id: patientId, chief_complaint: null },
      consultation: { ...consultation },
    }
  }),
}))

import { GET, POST, PUT } from '@/app/api/consultations/[id]/follow-up/route'

const EAR = 'Doctor sahab mere left ear mein teen din se bahut dard hai aur kal raat se thoda discharge bhi aa raha hai.'
const THROAT = 'Mera gala bahut kharab hai, nigalne mein dard hota hai aur awaaz bhi baith gayi hai do hafte se.'

function stored(text: string) {
  return serializeTranscriptDocument(emptyTranscriptDocument({ segments: [{ speakerId: null, text }] }))
}

/** Deterministic stand-in for the model: questions depend on what the transcript actually says. */
const mockFetch = jest.fn(async (_url: string, init: { body: string }) => {
  const prompt = JSON.parse(init.body).messages[1].content as string
  const questions = prompt.includes('gala')
    ? [
        { text: 'Is there any difficulty breathing or drooling?', gap_category: 'red_flags', rationale: 'Airway red flags not asked' },
        { text: 'Do you smoke or use tobacco?', gap_category: 'past_history', rationale: 'Two-week hoarseness risk factors' },
      ]
    : [
        { text: 'Has there been any fever with the ear pain?', gap_category: 'associated_symptoms', rationale: 'Fever not mentioned' },
        { text: 'Is your hearing reduced in the left ear?', gap_category: 'associated_symptoms', rationale: 'Hearing not mentioned' },
      ]
  const answered = prompt.includes('A (doctor-recorded)')
  return {
    ok: true,
    json: async () => ({
      choices: [
        {
          message: {
            content: JSON.stringify({
              stated_facts: [],
              gaps: [{ category: 'associated_symptoms', description: 'not stated' }],
              // When an answer exists the "model" (wrongly) repeats it — the route must filter it out.
              questions: answered ? [{ text: 'Has there been any fever with the ear pain?', gap_category: 'associated_symptoms', rationale: 'r' }, ...questions.slice(1)] : questions,
            }),
          },
        },
      ],
    }),
  }
})
global.fetch = mockFetch as unknown as typeof fetch

function req(body?: unknown) {
  return new Request('http://localhost/api/x', { method: 'POST', body: body ? JSON.stringify(body) : undefined })
}
const params = { params: { id: 'c1' } }

beforeEach(() => {
  jest.clearAllMocks()
  consentGranted = true
  process.env.GROQ_API_KEY = 'test'
  db.tables = {
    consultations: [
      {
        id: 'c1',
        clinic_id: 'clinic-a',
        patient_id: 'p1',
        status: 'PROCESSING',
        region: 'ear',
        transcript_text: stored(EAR),
        follow_up: [],
        follow_up_meta: null,
        updated_at: '2026-10-21T00:00:00.000Z',
      },
      { id: 'c-other', clinic_id: 'clinic-b', patient_id: 'p9', status: 'PROCESSING', transcript_text: stored(EAR), follow_up: [], updated_at: 'x' },
    ],
  }
})

describe('follow-up questions route', () => {
  it('refuses to generate without a saved transcript (no placeholder questions)', async () => {
    db.table('consultations')[0].transcript_text = null
    const res = await POST(req({ region: 'ear' }), params)
    expect(res.status).toBe(422)
    expect((await res.json()).code).toBe('no_transcript')
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('generates questions from the transcript and persists them with provenance', async () => {
    const res = await POST(req({ region: 'ear' }), params)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.items.map((i: { text: string }) => i.text)).toEqual([
      'Has there been any fever with the ear pain?',
      'Is your hearing reduced in the left ear?',
    ])
    expect(body.items.every((i: { source: string; answer: unknown }) => i.source === 'ai' && i.answer === null)).toBe(true)
    expect(db.table('consultations')[0].follow_up).toHaveLength(2)
    expect((db.table('consultations')[0].follow_up_meta as { input_hash: string }).input_hash).toMatch(/^[a-f0-9]{64}$/)
  })

  it('different transcripts produce different questions', async () => {
    const ear = await (await POST(req({ region: 'ear' }), params)).json()
    db.table('consultations')[0].transcript_text = stored(THROAT)
    const throat = await (await POST(req({ region: 'throat' }), params)).json()
    expect(throat.items.map((i: { text: string }) => i.text)).not.toEqual(ear.items.map((i: { text: string }) => i.text))
    expect(throat.items[0].text).toMatch(/breathing/)
  })

  it('reuses stored questions when nothing changed (no second model call)', async () => {
    await POST(req({ region: 'ear' }), params)
    const second = await (await POST(req({ region: 'ear' }), params)).json()
    expect(second.cached).toBe(true)
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })

  it('records a doctor answer, keeps it, and does not re-ask it after regeneration', async () => {
    const first = await (await POST(req({ region: 'ear' }), params)).json()
    const fever = first.items.find((i: { text: string }) => i.text.includes('fever'))
    const put = await PUT(new Request('http://localhost', { method: 'PUT', body: JSON.stringify({ questionId: fever.id, answer: 'No fever' }) }), params)
    expect(put.status).toBe(200)
    const stored1 = (await put.json()).items.find((i: { id: string }) => i.id === fever.id)
    expect(stored1).toMatchObject({ answer: 'No fever', answer_source: 'doctor', answered_by: 'doc-a' })

    const regenerated = await (await POST(req({ region: 'ear' }), params)).json()
    expect(regenerated.cached).toBe(false)
    const texts = regenerated.items.map((i: { text: string }) => i.text)
    expect(texts.filter((t: string) => t.includes('fever'))).toHaveLength(1) // only the answered one
    expect(regenerated.items.find((i: { id: string }) => i.id === fever.id).answer).toBe('No fever')
    const sentPrompt = JSON.parse(mockFetch.mock.calls[1][1].body).messages[1].content
    expect(sentPrompt).toContain('A (doctor-recorded): No fever')
  })

  it('locks questions and answers once the consultation is finalized', async () => {
    await POST(req({ region: 'ear' }), params)
    const id = (db.table('consultations')[0].follow_up as Array<{ id: string }>)[0].id
    db.table('consultations')[0].status = 'COMPLETED'
    expect((await POST(req({ region: 'ear' }), params)).status).toBe(409)
    const put = await PUT(new Request('http://localhost', { method: 'PUT', body: JSON.stringify({ questionId: id, answer: 'x' }) }), params)
    expect(put.status).toBe(409)
  })

  it('denies another clinic’s consultation', async () => {
    const res = await GET(new Request('http://localhost'), { params: { id: 'c-other' } })
    expect(res.status).toBe(403)
    const post = await POST(req({ region: 'ear' }), { params: { id: 'c-other' } })
    expect(post.status).toBe(403)
  })

  it('requires AI consent', async () => {
    consentGranted = false
    const res = await POST(req({ region: 'ear' }), params)
    expect(res.status).toBe(403)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('reports model failure truthfully and keeps existing questions', async () => {
    await POST(req({ region: 'ear' }), params)
    db.table('consultations')[0].transcript_text = stored(THROAT)
    mockFetch.mockImplementationOnce(async () => {
      throw new Error('network down')
    })
    const res = await POST(req({ region: 'throat' }), params)
    expect(res.status).toBe(503)
    const body = await res.json()
    expect(body.code).toBe('llm_unavailable')
    expect(body.items).toHaveLength(2)
  })
})
