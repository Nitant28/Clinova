/**
 * Long recordings: Sarvam REST rejects audio over 30 s, so a Batch failure on a real consultation must
 * surface as a provider failure (the route's backup may run), never as "audio rejected".
 */
import { estimateAudioSeconds, transcribeWithSarvam } from '@/lib/ai/providers/sarvam/stt'
import { classifySttError } from '@/lib/ai/stt-policy'

const realFetch = global.fetch
let calls: string[] = []

function mockFetch(handler: (url: string) => Response | Promise<Response>) {
  global.fetch = jest.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    calls.push(url)
    return handler(url)
  }) as unknown as typeof fetch
}

beforeEach(() => {
  calls = []
  process.env.SARVAM_API_KEY = 'test-key'
  delete process.env.SARVAM_DIARIZATION
  jest.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  global.fetch = realFetch
  jest.restoreAllMocks()
})

const webmOfSeconds = (s: number) => Buffer.alloc(Math.round(s * 4_000)).toString('base64')

describe('estimateAudioSeconds', () => {
  it('estimates recorder Opus/WebM at ~4 KB/s and WAV at >=32 KB/s', () => {
    expect(estimateAudioSeconds(400_000, 'audio/webm')).toBe(100)
    expect(estimateAudioSeconds(320_000, 'audio/wav')).toBe(10)
    expect(estimateAudioSeconds(1_000, 'audio/mp4')).toBeNull()
  })
})

describe('transcribeWithSarvam on a long recording', () => {
  it('does not try REST and fails as a provider error when Batch fails', async () => {
    mockFetch(() => new Response('upstream down', { status: 503 }))
    const err = await transcribeWithSarvam({ base64: webmOfSeconds(120), mimeType: 'audio/webm', languageCode: 'hi-IN' }).catch((e) => e)
    expect(err.message).toMatch(/^SARVAM_BATCH_FAILED/)
    expect(classifySttError(err).code).toBe('stt_provider_error') // eligible for the Gemini backup
    expect(calls.some((u) => u === 'https://api.sarvam.ai/speech-to-text')).toBe(false) // REST skipped
  })

  it('maps a REST "over 30 seconds" refusal to a provider failure, not audio_rejected', async () => {
    mockFetch((url) => {
      if (url === 'https://api.sarvam.ai/speech-to-text') {
        return new Response(
          JSON.stringify({ error: { message: 'Audio duration exceeds the maximum limit of 30 seconds. Please use the batch API for longer audio files.' } }),
          { status: 400 },
        )
      }
      return new Response('down', { status: 503 })
    })
    // A short-looking upload (size estimate says <30 s) whose real duration is longer.
    const err = await transcribeWithSarvam({ base64: webmOfSeconds(10), mimeType: 'audio/webm', languageCode: 'hi-IN' }).catch((e) => e)
    expect(err.message).toMatch(/^SARVAM_BATCH_FAILED/)
    expect(classifySttError(err).code).not.toBe('audio_rejected')
  })
})
