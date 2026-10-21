import { MAX_UPLOAD_RECORDING_BYTES,
  assembleRecordingBlob,
  baseMimeType,
  BrowserAudioRecorder,
  MIN_RECORDING_BYTES,
  pickSupportedMimeType,
} from '@/features/voice/client/audio-recorder'
import { requestTranscription } from '@/features/voice/client/transcribe-client'
import { deriveRecordingUiState, formatElapsed } from '@/features/voice/client/recording-state'
import { VoiceError } from '@/features/voice/errors'

function fakeStream(): MediaStream {
  const track = { stop: jest.fn() }
  return { getTracks: () => [track] } as unknown as MediaStream
}

function fakeRecorder(chunks: Blob[] = [new Blob(['header-and-audio'])]): {
  instance: {
    state: string
    ondataavailable: ((ev: { data: Blob }) => void) | null
    onstop: (() => void) | null
    start: jest.Mock
    stop: jest.Mock
    pause: jest.Mock
    resume: jest.Mock
  }
} {
  const instance = {
    state: 'inactive',
    ondataavailable: null as ((ev: { data: Blob }) => void) | null,
    onstop: null as (() => void) | null,
    start: jest.fn(() => {
      instance.state = 'recording'
    }),
    stop: jest.fn(() => {
      for (const data of chunks) {
        instance.ondataavailable?.({ data })
      }
      instance.state = 'inactive'
      instance.onstop?.()
    }),
    pause: jest.fn(() => {
      instance.state = 'paused'
    }),
    resume: jest.fn(() => {
      instance.state = 'recording'
    }),
  }
  return { instance }
}

describe('voice mime helpers', () => {
  it('strips codec parameters', () => {
    expect(baseMimeType('audio/webm;codecs=opus')).toBe('audio/webm')
  })

  it('picks the first supported candidate', () => {
    expect(pickSupportedMimeType((m) => m === 'audio/webm')).toBe('audio/webm')
  })

  it('assembles chunks into one blob', () => {
    const blob = assembleRecordingBlob([new Blob(['a']), new Blob(['b'])], 'audio/webm')
    expect(blob.type).toBe('audio/webm')
    expect(blob.size).toBeGreaterThan(0)
  })
})

describe('BrowserAudioRecorder', () => {
  it('returns a single blob on stop and does not transcribe', async () => {
    const { instance } = fakeRecorder()
    const getUserMedia = jest.fn().mockResolvedValue(fakeStream())
    const recorder = new BrowserAudioRecorder({
      getUserMedia,
      isTypeSupported: () => true,
      createMediaRecorder: () => instance,
    })

    await recorder.start()
    expect(instance.start).toHaveBeenCalledWith(1000)
    const blob = await recorder.stop()
    expect(blob.size).toBeGreaterThan(0)
    expect(instance.stop).toHaveBeenCalledTimes(1)
  })

  it('maps mic denial to VoiceError', async () => {
    const recorder = new BrowserAudioRecorder({
      getUserMedia: jest.fn().mockRejectedValue(new Error('denied')),
      isTypeSupported: () => true,
      createMediaRecorder: () => fakeRecorder().instance,
    })
    await expect(recorder.start()).rejects.toMatchObject({ code: 'permission_denied' })
  })

  it('pause and resume only when in the matching MediaRecorder state', async () => {
    const { instance } = fakeRecorder()
    const recorder = new BrowserAudioRecorder({
      getUserMedia: jest.fn().mockResolvedValue(fakeStream()),
      isTypeSupported: () => true,
      createMediaRecorder: () => instance,
    })
    await recorder.start()
    recorder.pause()
    expect(instance.pause).toHaveBeenCalled()
    recorder.resume()
    expect(instance.resume).toHaveBeenCalled()
    await recorder.stop()
  })

  it('throws not_recording if stop is called first', async () => {
    const recorder = new BrowserAudioRecorder({
      getUserMedia: jest.fn(),
      isTypeSupported: () => true,
      createMediaRecorder: () => fakeRecorder().instance,
    })
    await expect(recorder.stop()).rejects.toBeInstanceOf(VoiceError)
  })
})

describe('requestTranscription', () => {
  it('does not call the API for undersized audio', async () => {
    const fetchImpl = jest.fn()
    const result = await requestTranscription({
      audio: new Blob(['x']),
      languageCode: 'hi-IN',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    expect(result).toEqual({
      status: 'failed',
      errorCode: 'audio_too_short',
      errorMessage: 'Recording was too short to transcribe',
      retryAllowed: false,
    })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(new Blob(['x']).size).toBeLessThan(MIN_RECORDING_BYTES)
  })

  it('maps HTTP 200 empty transcript to failed, not success', async () => {
    const audio = new Blob([new Uint8Array(600)])
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ transcript: '   ', language_code: 'hi-IN' }),
    })
    const result = await requestTranscription({
      audio,
      languageCode: 'hi-IN',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    expect(result).toEqual({
      status: 'failed',
      errorCode: 'empty_transcript',
      errorMessage: 'Transcript was empty',
      retryAllowed: true,
    })
  })

  it('refuses recordings above the serverless upload limit before sending them', async () => {
    const fetchImpl = jest.fn()
    const result = await requestTranscription({
      audio: new Blob([new Uint8Array(MAX_UPLOAD_RECORDING_BYTES + 1)]),
      languageCode: 'hi-IN',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    expect(result.status).toBe('failed')
    if (result.status === 'failed') expect(result.errorCode).toBe('audio_too_large')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('surfaces provider and fallback labelling from the server', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ transcript: 'mere kaan mein dard hai', provider: 'gemini', fallback_used: true, fallback_note: 'review' }),
    })
    const result = await requestTranscription({
      audio: new Blob([new Uint8Array(600)]),
      languageCode: 'hi-IN',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    expect(result).toMatchObject({ status: 'completed', provider: 'gemini', fallbackUsed: true, fallbackNote: 'review' })
  })

  it('passes the server retry flag through on failure', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({ error: { code: 'stt_auth_failed', message: 'credentials rejected' }, retry_allowed: false }),
    })
    const result = await requestTranscription({
      audio: new Blob([new Uint8Array(600)]),
      languageCode: 'hi-IN',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    expect(result).toMatchObject({ status: 'failed', errorCode: 'stt_auth_failed', retryAllowed: false })
  })

  it('maps HTTP errors to failed, not an empty success', async () => {
    const audio = new Blob([new Uint8Array(600)])
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'Sarvam API error' }),
    })
    const result = await requestTranscription({
      audio,
      languageCode: 'en-IN',
      patientId: 'p1',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    expect(result.status).toBe('failed')
    if (result.status === 'failed') {
      expect(result.errorMessage).toContain('Sarvam')
    }
  })
})

describe('recording UI helpers', () => {
  it('formats elapsed time', () => {
    expect(formatElapsed(65)).toBe('01:05')
  })

  it('derives idle vs recording vs stopped', () => {
    expect(deriveRecordingUiState({ isRecording: true, elapsed: 0, hasTranscript: false })).toBe('recording')
    expect(deriveRecordingUiState({ isRecording: false, elapsed: 3, hasTranscript: false })).toBe('stopped')
    expect(deriveRecordingUiState({ isRecording: false, elapsed: 0, hasTranscript: false })).toBe('idle')
  })
})
