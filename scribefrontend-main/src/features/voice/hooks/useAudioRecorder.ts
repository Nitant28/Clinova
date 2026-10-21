'use client'

import { useRef, useState, useCallback } from 'react'
import { BrowserAudioRecorder, createBrowserAudioRecorder } from '../client/audio-recorder'
import { formatElapsed } from '../client/recording-state'
import { requestTranscription } from '../client/transcribe-client'
import { MAX_RECORDING_SECONDS } from '../limits'
import { VoiceError } from '../errors'
import type { LanguageCode, ProcessingStatus } from '../types'

export { SUPPORTED_LANGUAGES, type LanguageCode } from '../types'

interface Options {
  languageCode?: LanguageCode
  patientId?: string | null
  consultationId?: string | null
  onError?: (message: string) => void
  onTranscribed?: (fullTranscript: string, consultationId?: string) => void
}

export function useAudioRecorder({
  languageCode = 'hi-IN',
  patientId,
  consultationId,
  onError,
  onTranscribed,
}: Options = {}) {
  const [isRecording, setIsRecording] = useState(false)
  const [isPaused, setIsPaused] = useState(false)
  const [isTranscribing, setIsTranscribing] = useState(false)
  const [transcript, setTranscript] = useState('')
  /** Background-job progress for long recordings, e.g. "Uploading recording…". */
  const [progressNote, setProgressNote] = useState<string | null>(null)
  const [transcriptionStatus, setTranscriptionStatus] = useState<ProcessingStatus>('not_started')
  const [elapsed, setElapsed] = useState(0)
  const [canRetry, setCanRetry] = useState(false)
  const [lastErrorCode, setLastErrorCode] = useState<string | null>(null)
  const [fallbackNote, setFallbackNote] = useState<string | null>(null)
  const [provider, setProvider] = useState<string | null>(null)

  // Last recorded audio stays in memory (never persisted) so a failed transcription can be retried
  // without asking the patient to repeat the consultation. Cleared on success or a new recording.
  const lastBlobRef = useRef<Blob | null>(null)
  const inFlightRef = useRef(false)
  const recorderRef = useRef<BrowserAudioRecorder | null>(null)
  const clockRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const elapsedRef = useRef(0)
  const langRef = useRef(languageCode)
  langRef.current = languageCode
  const patientIdRef = useRef(patientId)
  patientIdRef.current = patientId
  const consultationIdRef = useRef(consultationId)
  consultationIdRef.current = consultationId
  const onErrorRef = useRef(onError)
  onErrorRef.current = onError
  const onTranscribedRef = useRef(onTranscribed)
  onTranscribedRef.current = onTranscribed

  const stopRef = useRef<(() => Promise<void>) | null>(null)
  // One tick per second; at the length cap the recording stops itself and goes to transcription.
  const tick = () => {
    elapsedRef.current += 1
    setElapsed(elapsedRef.current)
    if (elapsedRef.current >= MAX_RECORDING_SECONDS) void stopRef.current?.()
  }

  const clearClock = () => {
    if (clockRef.current) {
      clearInterval(clockRef.current)
      clockRef.current = null
    }
  }

  const transcribeBlob = useCallback(async (blob: Blob) => {
    if (inFlightRef.current) return
    inFlightRef.current = true
    setIsTranscribing(true)
    setTranscriptionStatus('processing')
    setCanRetry(false)
    setLastErrorCode(null)

    const result = await requestTranscription({
      audio: blob,
      languageCode: langRef.current,
      patientId: patientIdRef.current,
      consultationId: consultationIdRef.current,
      durationSeconds: elapsedRef.current,
      onPhase: (phase, seconds) =>
        setProgressNote(
          phase === 'uploading'
            ? 'Uploading recording…'
            : `Transcribing the full consultation${seconds ? ` · ${formatElapsed(seconds)}` : '…'}`,
        ),
    })

    setProgressNote(null)
    inFlightRef.current = false
    setIsTranscribing(false)

    if (result.status === 'completed') {
      lastBlobRef.current = null
      setTranscriptionStatus('completed')
      setTranscript(result.text)
      setProvider(result.provider ?? null)
      setFallbackNote(result.fallbackUsed ? result.fallbackNote ?? 'Fallback transcription used — review carefully.' : null)
      onTranscribedRef.current?.(result.text, result.consultationId)
      return
    }

    setTranscriptionStatus('failed')
    const failed = result.status === 'failed' ? result : null
    setLastErrorCode(failed?.errorCode ?? 'transcription_failed')
    setCanRetry(Boolean(failed?.retryAllowed !== false && lastBlobRef.current))
    onErrorRef.current?.(failed?.errorMessage ?? 'Transcription failed')
  }, [])

  const retry = useCallback(async () => {
    if (!lastBlobRef.current) return
    await transcribeBlob(lastBlobRef.current)
  }, [transcribeBlob])

  const start = useCallback(async () => {
    lastBlobRef.current = null
    setCanRetry(false)
    setLastErrorCode(null)
    setFallbackNote(null)
    setTranscript('')
    setTranscriptionStatus('not_started')
    setElapsed(0)
    elapsedRef.current = 0
    clearClock()

    if (recorderRef.current) {
      try {
        await recorderRef.current.stop()
      } catch {
        /* previous session already inactive */
      }
      recorderRef.current = null
    }

    const recorder = createBrowserAudioRecorder()
    recorderRef.current = recorder
    try {
      await recorder.start()
    } catch (err) {
      recorderRef.current = null
      const message = err instanceof VoiceError ? err.message : 'Recording failed'
      onErrorRef.current?.(message)
      return
    }

    setIsRecording(true)
    clockRef.current = setInterval(tick, 1_000)
  }, [])

  const stop = useCallback(async () => {
    clearClock()
    const recorder = recorderRef.current
    recorderRef.current = null

    if (!recorder) {
      setIsRecording(false)
      return
    }

    let blob: Blob
    try {
      blob = await recorder.stop()
    } catch (err) {
      setIsRecording(false)
      const message = err instanceof VoiceError ? err.message : 'Recording failed'
      onErrorRef.current?.(message)
      return
    }

    setIsRecording(false)
    setIsPaused(false)
    lastBlobRef.current = blob
    await transcribeBlob(blob)
  }, [transcribeBlob])

  stopRef.current = stop

  const pause = useCallback(() => {
    if (!recorderRef.current || !isRecording || isPaused) return
    try {
      recorderRef.current.pause()
      clearClock()
      setIsPaused(true)
    } catch {}
  }, [isRecording, isPaused])

  const resume = useCallback(() => {
    if (!recorderRef.current || !isRecording || !isPaused) return
    try {
      recorderRef.current.resume()
      setIsPaused(false)
      clockRef.current = setInterval(tick, 1_000)
    } catch {}
  }, [isRecording, isPaused])

  const reset = useCallback(() => {
    lastBlobRef.current = null
    setCanRetry(false)
    setTranscript('')
    setTranscriptionStatus('not_started')
    setElapsed(0)
    elapsedRef.current = 0
    setIsPaused(false)
  }, [])

  return {
    start,
    stop,
    pause,
    resume,
    reset,
    retry,
    canRetry,
    lastErrorCode,
    fallbackNote,
    provider,
    isRecording,
    isPaused,
    isTranscribing,
    transcriptionStatus,
    transcript,
    progressNote,
    maxRecordingSeconds: MAX_RECORDING_SECONDS,
    elapsed,
    formatElapsed,
  }
}
