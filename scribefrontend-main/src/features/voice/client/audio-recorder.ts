import { MAX_JOB_AUDIO_BYTES } from '../limits'
import { requestMicrophoneStream, stopMediaStream } from './audio-permissions'
import { VoiceError } from '../errors'

export const CANDIDATE_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/mp4',
] as const

/** Sarvam and similar APIs reject `audio/webm;codecs=opus` — keep the type without parameters. */
export function baseMimeType(mime: string): string {
  return mime.split(';')[0].trim() || 'audio/webm'
}

export function pickSupportedMimeType(isTypeSupported: (mime: string) => boolean): string {
  return CANDIDATE_MIME_TYPES.find((m) => isTypeSupported(m)) ?? ''
}

export function assembleRecordingBlob(chunks: Blob[], mimeType: string): Blob {
  return new Blob(chunks, { type: mimeType || 'audio/webm' })
}

export const MIN_RECORDING_BYTES = 500
export const DEFAULT_TIMESLICE_MS = 1_000
/**
 * Speech-grade Opus (~4 KB/s): a 30-minute consultation is ~7 MB. Browser defaults (~128 kbps)
 * would be four times larger for no transcription benefit.
 */
export const SPEECH_AUDIO_BITS_PER_SECOND = 32_000
/** Largest recording the app will transcribe (direct-to-storage background job). */
export const MAX_UPLOAD_RECORDING_BYTES = MAX_JOB_AUDIO_BYTES

export interface AudioRecorder {
  start(): Promise<void>
  pause(): void
  resume(): void
  stop(): Promise<Blob>
}

export type MediaRecorderLike = {
  state: string
  ondataavailable: ((ev: { data: Blob }) => void) | null
  onstop: (() => void) | null
  start: (timeslice?: number) => void
  stop: () => void
  pause: () => void
  resume: () => void
}

export type AudioRecorderDeps = {
  getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>
  isTypeSupported?: (mime: string) => boolean
  createMediaRecorder?: (stream: MediaStream, mimeType: string) => MediaRecorderLike
  timesliceMs?: number
}

function defaultCreateMediaRecorder(stream: MediaStream, mimeType: string): MediaRecorderLike {
  const options: MediaRecorderOptions = { audioBitsPerSecond: SPEECH_AUDIO_BITS_PER_SECOND }
  if (mimeType) options.mimeType = mimeType
  return new MediaRecorder(stream, options) as unknown as MediaRecorderLike
}

/**
 * Browser microphone → one Blob. Does not upload, transcribe, or touch the database.
 */
export class BrowserAudioRecorder implements AudioRecorder {
  private stream: MediaStream | null = null
  private recorder: MediaRecorderLike | null = null
  private chunks: Blob[] = []
  private mime = 'audio/webm'
  private recording = false

  constructor(private readonly deps: AudioRecorderDeps = {}) {}

  get mimeType(): string {
    return this.mime
  }

  async start(): Promise<void> {
    if (this.recording) {
      throw new VoiceError('already_recording', 'Recording is already in progress')
    }

    const isTypeSupported =
      this.deps.isTypeSupported ??
      ((m: string) => (typeof MediaRecorder !== 'undefined' ? MediaRecorder.isTypeSupported(m) : false))

    this.stream = await requestMicrophoneStream(this.deps.getUserMedia)
    const fullMime = pickSupportedMimeType(isTypeSupported)
    this.mime = baseMimeType(fullMime)
    this.chunks = []

    const create = this.deps.createMediaRecorder ?? defaultCreateMediaRecorder
    const recorder = create(this.stream, fullMime)
    this.recorder = recorder

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.chunks.push(e.data)
    }

    recorder.start(this.deps.timesliceMs ?? DEFAULT_TIMESLICE_MS)
    this.recording = true
  }

  pause(): void {
    if (!this.recorder || this.recorder.state !== 'recording') return
    this.recorder.pause()
  }

  resume(): void {
    if (!this.recorder || this.recorder.state !== 'paused') return
    this.recorder.resume()
  }

  async stop(): Promise<Blob> {
    if (!this.recording || !this.recorder) {
      this.release()
      throw new VoiceError('not_recording', 'No active recording to stop')
    }

    const recorder = this.recorder
    if (recorder.state !== 'inactive') {
      await new Promise<void>((resolve) => {
        recorder.onstop = () => resolve()
        recorder.stop()
      })
    }

    const blob = assembleRecordingBlob(this.chunks, this.mime)
    this.release()
    return blob
  }

  private release(): void {
    stopMediaStream(this.stream)
    this.stream = null
    this.recorder = null
    this.chunks = []
    this.recording = false
  }
}

export function createBrowserAudioRecorder(deps?: AudioRecorderDeps): BrowserAudioRecorder {
  return new BrowserAudioRecorder(deps)
}
