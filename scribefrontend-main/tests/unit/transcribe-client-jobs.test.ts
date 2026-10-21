/**
 * Browser side of long-consultation transcription: signed upload → start job → poll until done.
 */
import { requestTranscription } from '@/features/voice/client/transcribe-client'
import { SYNC_MAX_BYTES } from '@/features/voice/limits'

const longRecording = () => new Blob([new Uint8Array(SYNC_MAX_BYTES + 1_000)], { type: 'audio/webm;codecs=opus' })

function json(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response
}

const signed = { success: true, path: 'c/k/a.webm', signed_url: 'https://storage.example/upload/a.webm', token: 'tok', mime_type: 'audio/webm' }

describe('requestTranscription for long recordings (background job)', () => {
  it('uploads directly to storage, starts the job and polls until the diarized transcript is ready', async () => {
    const calls: string[] = []
    const fetchImpl = jest.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`)
      if (url === '/api/voice/transcribe/upload') return json(200, signed)
      if (url === signed.signed_url) {
        expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer tok')
        return json(200, {})
      }
      if (url === '/api/voice/transcribe/jobs') return json(202, { state: 'processing', elapsed_seconds: 0 })
      const polls = calls.filter((c) => c.startsWith('GET /api/voice/transcribe/jobs')).length
      return polls < 3
        ? json(202, { state: 'processing', elapsed_seconds: polls * 3 })
        : json(200, { state: 'completed', transcript: '{"format":"medikiosk_transcript_v1"}', diarization_available: true, provider: 'sarvam', fallback_used: false })
    })
    const phases: string[] = []
    const result = await requestTranscription({
      audio: longRecording(),
      languageCode: 'hi-IN',
      consultationId: 'k',
      durationSeconds: 1500,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      sleep: async () => {},
      onPhase: (p, s) => phases.push(`${p}${s !== undefined ? `:${s}` : ''}`),
    })
    expect(result).toMatchObject({ status: 'completed', diarizationAvailable: true, provider: 'sarvam', fallbackUsed: false })
    expect(calls.slice(0, 3)).toEqual(['POST /api/voice/transcribe/upload', `PUT ${signed.signed_url}`, 'POST /api/voice/transcribe/jobs'])
    expect(phases[0]).toBe('uploading')
    expect(phases).toContain('transcribing:6')
    // The audio itself never goes through an API route.
    const startBody = JSON.parse(String((fetchImpl.mock.calls[2] as unknown[])[1] && ((fetchImpl.mock.calls[2] as [string, RequestInit])[1].body)))
    expect(startBody).toEqual({ consultation_id: 'k', path: 'c/k/a.webm', language_code: 'hi-IN', duration_seconds: 1500 })
  })

  it('keeps polling through brief network loss', async () => {
    let polls = 0
    const fetchImpl = jest.fn(async (url: string) => {
      if (url === '/api/voice/transcribe/upload') return json(200, signed)
      if (url === signed.signed_url) return json(200, {})
      if (url === '/api/voice/transcribe/jobs') return json(202, { state: 'processing' })
      polls++
      if (polls <= 2) throw new TypeError('Failed to fetch')
      return json(200, { state: 'completed', transcript: 'x', provider: 'sarvam' })
    })
    const result = await requestTranscription({ audio: longRecording(), languageCode: 'hi-IN', consultationId: 'k', fetchImpl: fetchImpl as unknown as typeof fetch, sleep: async () => {} })
    expect(result.status).toBe('completed')
  })

  it('surfaces the server’s failure message (e.g. an incomplete backup transcript)', async () => {
    const fetchImpl = jest.fn(async (url: string) => {
      if (url === '/api/voice/transcribe/upload') return json(200, signed)
      if (url === signed.signed_url) return json(200, {})
      if (url === '/api/voice/transcribe/jobs') return json(202, { state: 'processing' })
      return json(422, { state: 'failed', error: { code: 'stt_incomplete', message: 'The backup speech service returned only part of the recording. Please retry.' }, retry_allowed: true })
    })
    const result = await requestTranscription({ audio: longRecording(), languageCode: 'hi-IN', consultationId: 'k', fetchImpl: fetchImpl as unknown as typeof fetch, sleep: async () => {} })
    expect(result).toEqual({ status: 'failed', errorCode: 'stt_incomplete', errorMessage: expect.stringContaining('only part'), retryAllowed: true })
  })

  it('reports a failed storage upload as retryable without starting a job', async () => {
    const fetchImpl = jest.fn(async (url: string) => {
      if (url === '/api/voice/transcribe/upload') return json(200, signed)
      return json(500, {})
    })
    const result = await requestTranscription({ audio: longRecording(), languageCode: 'hi-IN', consultationId: 'k', fetchImpl: fetchImpl as unknown as typeof fetch, sleep: async () => {} })
    expect(result).toMatchObject({ status: 'failed', errorCode: 'upload_failed', retryAllowed: true })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })
})
