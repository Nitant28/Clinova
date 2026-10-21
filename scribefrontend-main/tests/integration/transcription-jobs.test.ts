/**
 * Label: mocked integration. Background transcription jobs for long consultations
 * (upload → Sarvam Batch job → polling → save), with stubbed providers and the in-memory DB.
 */
import { FakeDb } from '../helpers/fake-supabase'
import {
  FALLBACK_LEASE_MS,
  SARVAM_JOB_MAX_MS,
  pollTranscriptionJob,
  startTranscriptionJob,
  type JobDeps,
} from '@/features/voice/server/transcription-jobs'

const CLINIC = '11111111-1111-4111-8111-111111111111'
const CONSULT = '22222222-2222-4222-8222-222222222222'
const PATH = `${CLINIC}/${CONSULT}/33333333-3333-4333-8333-333333333333.webm`

let db: FakeDb
let clock: number
let removed: string[]

function consent(type: string, purpose: string) {
  return { patient_id: 'p1', consent_type: type, purpose, status: 'active' }
}

function deps(overrides: Partial<JobDeps> = {}): JobDeps {
  return {
    store: {
      upload: jest.fn(),
      remove: jest.fn(async (p: string) => void removed.push(p)),
      signedUrl: jest.fn(),
      createSignedUpload: jest.fn(),
      download: jest.fn(async () => Buffer.alloc(3_600_000)), // ~15 min at 32 kbps
    },
    startSarvam: jest.fn(async () => 'job-1'),
    checkSarvam: jest.fn(async () => ({ state: 'running' as const })),
    gemini: jest.fn(),
    fallbackEnabled: () => true,
    now: () => clock,
    ...overrides,
  }
}

function ctx() {
  const consultation = db.table('consultations')[0] as { id: string; patient_id: string; status: string; transcript_text: string | null; stt_job: unknown }
  return { supabase: db.client() as never, userId: 'doc-1', clinicId: CLINIC, consultation: { ...consultation } }
}

const row = () => db.table('consultations')[0] as Record<string, unknown>

const diarized = {
  transcript: 'Namaste bataiye kya takleef hai Mere left ear mein dard hai',
  language_code: 'hi-IN',
  usedBatch: true,
  diarizationAvailable: true,
  segments: [
    { speakerId: '0', text: 'Namaste, bataiye kya takleef hai?', startTimeSeconds: 0.2 },
    { speakerId: '1', text: 'Mere left ear mein dard hai.', startTimeSeconds: 3.1 },
  ],
}

beforeEach(() => {
  clock = Date.parse('2026-10-22T10:00:00Z')
  removed = []
  jest.spyOn(console, 'warn').mockImplementation(() => {})
  db = new FakeDb({
    consultations: [{ id: CONSULT, clinic_id: CLINIC, patient_id: 'p1', status: 'CONSENT_GRANTED', transcript_text: null, stt_job: null }],
    consents: [consent('CONSULTATION_RECORDING', 'clinical_documentation')],
    audit_logs: [],
  })
})

afterEach(() => jest.restoreAllMocks())

describe('starting a background transcription', () => {
  it('refuses an upload path that belongs to another clinic or consultation', async () => {
    const d = deps()
    const res = await startTranscriptionJob(ctx(), { path: `99999999-9999-4999-8999-999999999999/${CONSULT}/x.webm` }, d)
    expect(res).toMatchObject({ state: 'failed', error: { code: 'invalid_upload' } })
    expect(d.store.download).not.toHaveBeenCalled()
  })

  it('starts the Sarvam job and records it on the consultation', async () => {
    const d = deps()
    const res = await startTranscriptionJob(ctx(), { path: PATH, languageCode: 'hi-IN', durationSeconds: 900 }, d)
    expect(res).toMatchObject({ state: 'processing', provider: 'sarvam' })
    expect(row().status).toBe('RECORDING')
    expect(row().stt_job).toMatchObject({ provider: 'sarvam', job_id: 'job-1', audio_path: PATH, duration_seconds: 900, state: 'processing' })
  })
})

describe('polling a background transcription', () => {
  async function started(d: JobDeps) {
    await startTranscriptionJob(ctx(), { path: PATH, languageCode: 'hi-IN', durationSeconds: 900 }, d)
  }

  it('stays processing while Sarvam works, then saves the diarized transcript and deletes the audio', async () => {
    const d = deps()
    await started(d)
    clock += 10_000
    expect(await pollTranscriptionJob(ctx(), d)).toMatchObject({ state: 'processing', elapsed_seconds: 10 })

    ;(d.checkSarvam as jest.Mock).mockResolvedValueOnce({ state: 'completed', result: diarized })
    const done = await pollTranscriptionJob(ctx(), d)
    expect(done).toMatchObject({ state: 'completed', provider: 'sarvam', diarization_available: true, fallback_used: false })
    const saved = JSON.parse(String(row().transcript_text))
    expect(saved.segments.map((s: { speakerId: string }) => s.speakerId)).toEqual(['0', '1'])
    expect(row().stt_job).toBeNull()
    expect(row().status).toBe('PROCESSING')
    expect(removed).toEqual([PATH])
    expect(JSON.stringify(db.table('audit_logs'))).not.toContain('dard') // no transcript text in audit
  })

  it('treats a network error during a status check as "still processing", not a failure', async () => {
    const d = deps({ checkSarvam: jest.fn(async () => Promise.reject(new Error('SARVAM_BATCH_NETWORK: STATUS ECONNRESET'))) })
    await started(d)
    expect(await pollTranscriptionJob(ctx(), d)).toMatchObject({ state: 'processing' })
    expect(row().stt_job).not.toBeNull()
    expect(removed).toEqual([])
  })

  it('without cross-border consent a Sarvam failure is reported, Gemini is not called, and the audio is deleted', async () => {
    const d = deps({ checkSarvam: jest.fn(async () => ({ state: 'failed' as const, reason: 'provider reported job failure' })) })
    await started(d)
    const res = await pollTranscriptionJob(ctx(), d)
    expect(res).toMatchObject({ state: 'failed', error: { code: 'stt_provider_error' }, retry_allowed: true })
    expect(d.gemini).not.toHaveBeenCalled()
    expect(row().status).toBe('TRANSCRIPTION_FAILED')
    expect(row().stt_job).toBeNull()
    expect(removed).toEqual([PATH])
  })

  it('with consent a Sarvam failure falls back to diarized Gemini and labels it', async () => {
    db.table('consents').push(consent('AI_PROCESSING', 'cross_border_ai'))
    const long = 'Doctor sahab mere left ear mein teen din se bahut dard hai aur paani aa raha hai. '.repeat(120)
    const d = deps({
      checkSarvam: jest.fn(async () => ({ state: 'failed' as const, reason: 'x' })),
      gemini: jest.fn(async () => ({ model: 'gemini-3.5-flash', segments: [{ speakerId: '0', text: 'Kya takleef hai?' }, { speakerId: '1', text: long }] })),
    })
    await started(d)
    const res = await pollTranscriptionJob(ctx(), d)
    expect(res).toMatchObject({ state: 'completed', provider: 'gemini', fallback_used: true, diarization_available: true })
    expect(String(row().transcript_text)).toContain('teen din se')
    expect(removed).toEqual([PATH])
  })

  it('rejects a Gemini backup transcript that stops early instead of saving it', async () => {
    db.table('consents').push(consent('AI_PROCESSING', 'cross_border_ai'))
    const d = deps({
      checkSarvam: jest.fn(async () => ({ state: 'failed' as const, reason: 'x' })),
      gemini: jest.fn(async () => ({ model: 'gemini-3.5-flash', segments: [{ speakerId: '0', text: 'Namaste, bataiye kya takleef hai?' }] })),
    })
    await started(d)
    const res = await pollTranscriptionJob(ctx(), d)
    expect(res).toMatchObject({ state: 'failed', error: { code: 'stt_incomplete' } })
    expect(row().transcript_text).toBeNull()
    expect(row().status).toBe('TRANSCRIPTION_FAILED')
  })

  it('gives up on a Sarvam job that runs past the limit', async () => {
    const d = deps()
    await started(d)
    clock += SARVAM_JOB_MAX_MS + 1_000
    const res = await pollTranscriptionJob(ctx(), d)
    expect(res).toMatchObject({ state: 'failed', error: { code: 'stt_timeout' } })
    expect(d.checkSarvam).not.toHaveBeenCalled()
  })

  it('reports "processing" while a Gemini backup run holds its lease, and fails once the lease is stale', async () => {
    const d = deps()
    await started(d)
    db.table('consultations')[0].stt_job = { ...(row().stt_job as object), state: 'fallback_running', fallback_started_at: new Date(clock).toISOString() }
    expect(await pollTranscriptionJob(ctx(), d)).toMatchObject({ state: 'processing', provider: 'gemini' })
    clock += FALLBACK_LEASE_MS + 1_000
    expect(await pollTranscriptionJob(ctx(), d)).toMatchObject({ state: 'failed' })
  })

  it('returns the stored transcript when there is no job in flight', async () => {
    const d = deps()
    expect(await pollTranscriptionJob(ctx(), d)).toEqual({ state: 'idle' })
  })
})

describe('when Sarvam cannot even start', () => {
  it('uses the already-downloaded audio for the consented Gemini backup straight away', async () => {
    db.table('consents').push(consent('AI_PROCESSING', 'cross_border_ai'))
    const long = 'Gale mein do hafte se dard hai aur awaaz baith gayi hai. '.repeat(150)
    const d = deps({
      startSarvam: jest.fn(async () => Promise.reject(new Error('SARVAM_BATCH_NETWORK: CREATE network'))),
      gemini: jest.fn(async () => ({ model: 'gemini-3.5-flash', segments: [{ speakerId: '0', text: 'Baithiye' }, { speakerId: '1', text: long }] })),
    })
    const res = await startTranscriptionJob(ctx(), { path: PATH, languageCode: 'hi-IN', durationSeconds: 900 }, d)
    expect(res).toMatchObject({ state: 'completed', provider: 'gemini', fallback_used: true })
    expect(d.store.download).toHaveBeenCalledTimes(1) // not downloaded twice
  })
})
