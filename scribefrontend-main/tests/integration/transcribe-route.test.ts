/**
 * Label: mocked integration. POST /api/voice/transcribe outcomes with a mocked STT provider.
 * Real Sarvam behaviour is verified separately in tests/security/live/ai-pipeline.live.test.ts.
 */
import { FakeDb } from '../helpers/fake-supabase'

const db = new FakeDb()
const ctx = { userId: 'doc-a', clinicId: 'clinic-a', role: 'doctor' }
const transcribe = jest.fn()
const geminiTranscribe = jest.fn()

jest.mock('@/lib/db/supabase/server', () => ({ createClient: jest.fn(async () => db.client()) }))
jest.mock('@/lib/security/auth', () => ({
  getAuthorizedClinicContext: jest.fn(async () => ctx),
  verifyConsultationAccess: jest.fn(async (clinicId: string, id: string) => {
    const row = db.table('consultations').find((c) => c.id === id && c.clinic_id === clinicId)
    if (!row) throw new Error('Forbidden: Consultation not found in this clinic')
    return { ...row }
  }),
}))
jest.mock('@/lib/ai/registry', () => ({ getSpeechToTextProvider: () => ({ id: 'sarvam', transcribe }) }))
jest.mock('@/lib/ai/providers/gemini/diarized-stt', () => ({
  ...jest.requireActual('@/lib/ai/providers/gemini/diarized-stt'),
  transcribeWithGeminiDiarized: geminiTranscribe,
}))

import { POST } from '@/app/api/voice/transcribe/route'

function request(bytes = 2000, consultationId = 'c1', durationSeconds?: number) {
  const form = new FormData()
  if (durationSeconds) form.append('duration_seconds', String(durationSeconds))
  form.append('audio', new Blob([new Uint8Array(bytes)], { type: 'audio/webm' }), 'rec.webm')
  form.append('language_code', 'hi-IN')
  form.append('consultation_id', consultationId)
  return new Request('http://localhost/api/voice/transcribe', { method: 'POST', body: form })
}

function consent(type: string, purpose: string) {
  return { patient_id: 'p1', consent_type: type, purpose, status: 'active' }
}

beforeEach(() => {
  jest.clearAllMocks()
  delete process.env.AI_STT_FALLBACK
  db.tables = {
    consultations: [{ id: 'c1', clinic_id: 'clinic-a', patient_id: 'p1', status: 'CONSENT_GRANTED', transcript_text: null, updated_at: 't0' }],
    consents: [consent('PATIENT_DATA_COLLECTION', 'clinical_documentation'), consent('CONSULTATION_RECORDING', 'clinical_documentation')],
    audit_logs: [],
  }
})

describe('transcription route', () => {
  it('requires explicit recording consent — intake data consent alone is not enough', async () => {
    db.tables.consents = [consent('PATIENT_DATA_COLLECTION', 'clinical_documentation')]
    const res = await POST(request())
    expect(res.status).toBe(403)
    expect((await res.json()).error.code).toBe('consent_required')
    expect(transcribe).not.toHaveBeenCalled()
  })

  it('saves the transcript server-side and advances the state on success', async () => {
    transcribe.mockResolvedValueOnce({ text: 'mere kaan mein dard hai', model: 'saaras:v4', provider: 'sarvam', segments: [{ speakerId: null, text: 'mere kaan mein dard hai' }] })
    const res = await POST(request())
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.provider).toBe('sarvam')
    expect(body.fallback_used).toBe(false)
    const row = db.table('consultations')[0]
    expect(row.status).toBe('PROCESSING')
    expect(String(row.transcript_text)).toMatch(/mere kaan mein dard hai/i)
    expect(JSON.stringify(db.table('audit_logs'))).not.toContain('dard') // no transcript text in audit
  })

  it('reports a provider timeout as a retryable failure, not as "no speech"', async () => {
    transcribe.mockRejectedValueOnce(new Error('SARVAM_TIMEOUT: Request timed out after 45 seconds'))
    const res = await POST(request())
    expect(res.status).toBe(504)
    const body = await res.json()
    expect(body.error.code).toBe('stt_timeout')
    expect(body.retry_allowed).toBe(true)
    expect(db.table('consultations')[0].status).toBe('TRANSCRIPTION_FAILED')
  })

  it('reports credential failure as non-retryable and never falls back for it', async () => {
    process.env.AI_STT_FALLBACK = 'gemini'
    db.tables.consents.push(consent('AI_PROCESSING', 'cross_border_ai'))
    transcribe.mockRejectedValueOnce(new Error('SARVAM_AUTH_FAILED: Invalid or missing Sarvam API key'))
    const res = await POST(request())
    expect(res.status).toBe(503)
    const body = await res.json()
    expect(body.error.code).toBe('stt_auth_failed')
    expect(body.retry_allowed).toBe(false)
    expect(geminiTranscribe).not.toHaveBeenCalled()
  })

  it('distinguishes genuinely empty audio', async () => {
    transcribe.mockResolvedValueOnce({ text: '', model: 'saaras:v4', provider: 'sarvam' })
    const res = await POST(request())
    expect(res.status).toBe(422)
    expect((await res.json()).error.code).toBe('empty_transcript')
  })

  it('does not use the Gemini fallback when it is switched off', async () => {
    process.env.AI_STT_FALLBACK = 'off'
    db.tables.consents.push(consent('AI_PROCESSING', 'cross_border_ai'))
    transcribe.mockRejectedValueOnce(new Error('SARVAM_ERROR_500: boom'))
    const res = await POST(request())
    expect(res.status).toBe(502)
    expect(geminiTranscribe).not.toHaveBeenCalled()
  })

  it('uses the diarized Gemini fallback only with cross-border consent and labels it', async () => {
    process.env.AI_STT_FALLBACK = 'gemini'
    transcribe.mockRejectedValue(new Error('SARVAM_ERROR_500: boom'))
    geminiTranscribe.mockResolvedValue({
      model: 'gemini-3.5-flash',
      segments: [
        { speakerId: '0', text: 'kya takleef hai' },
        { speakerId: '1', text: 'mere kaan mein dard hai' },
      ],
    })

    const withoutConsent = await POST(request())
    expect(withoutConsent.status).toBe(502)
    expect(geminiTranscribe).not.toHaveBeenCalled()

    db.tables.consents.push(consent('AI_PROCESSING', 'cross_border_ai'))
    db.table('consultations')[0].status = 'TRANSCRIPTION_FAILED'
    const withConsent = await POST(request())
    expect(withConsent.status).toBe(200)
    const body = await withConsent.json()
    expect(body.fallback_used).toBe(true)
    expect(body.fallback_note).toMatch(/review/i)
    expect(body.provider).toBe('gemini')
    const stored = JSON.parse(String(db.table('consultations')[0].transcript_text))
    expect(stored.diarizationAvailable).toBe(true)
    expect(stored.segments.map((x: { speakerId: string }) => x.speakerId)).toEqual(['0', '1'])
  })

  it('rejects a Gemini backup transcript that stops early instead of saving it', async () => {
    process.env.AI_STT_FALLBACK = 'gemini'
    db.tables.consents.push(consent('AI_PROCESSING', 'cross_border_ai'))
    transcribe.mockRejectedValue(new Error('SARVAM_ERROR_500: boom'))
    geminiTranscribe.mockResolvedValue({ model: 'gemini-3.5-flash', segments: [{ speakerId: '0', text: 'Namaste, bataiye kya takleef hai?' }] })
    const res = await POST(request(2000, 'c1', 900)) // a 15-minute recording, 33 characters back
    expect(res.status).toBe(502)
    expect(db.table('consultations')[0].transcript_text).toBeNull()
    expect(db.table('consultations')[0].status).toBe('TRANSCRIPTION_FAILED')
  })

  it('rejects oversize recordings before calling the provider', async () => {
    const res = await POST(request(5 * 1024 * 1024))
    expect(res.status).toBe(413)
    expect(transcribe).not.toHaveBeenCalled()
  })

  it('refuses to transcribe into a finalized consultation', async () => {
    db.table('consultations')[0].status = 'COMPLETED'
    const res = await POST(request())
    expect(res.status).toBe(409)
  })

  it('denies another clinic’s consultation', async () => {
    db.table('consultations').push({ id: 'c9', clinic_id: 'clinic-b', patient_id: 'p9', status: 'CONSENT_GRANTED' })
    const res = await POST(request(2000, 'c9'))
    expect(res.status).toBe(403)
  })
})
