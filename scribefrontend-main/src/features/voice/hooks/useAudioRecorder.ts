'use client'

import { useRef, useState, useCallback } from 'react'
import { BrowserAudioRecorder, createBrowserAudioRecorder } from '../client/audio-recorder'
import { formatElapsed } from '../client/recording-state'
import { requestTranscription } from '../client/transcribe-client'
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
  const [transcriptionStatus, setTranscriptionStatus] = useState<ProcessingStatus>('not_started')
  const [elapsed, setElapsed] = useState(0)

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

  const clearClock = () => {
    if (clockRef.current) {
      clearInterval(clockRef.current)
      clockRef.current = null
    }
  }

  const start = useCallback(async () => {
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
    clockRef.current = setInterval(() => {
      elapsedRef.current += 1
      setElapsed(elapsedRef.current)
    }, 1_000)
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
    setIsTranscribing(true)
    setTranscriptionStatus('processing')

    const result = await requestTranscription({
      audio: blob,
      languageCode: langRef.current,
      patientId: patientIdRef.current,
      consultationId: consultationIdRef.current,
      durationSeconds: elapsedRef.current,
    })

    setIsTranscribing(false)

    if (result.status === 'completed') {
      setTranscriptionStatus('completed')
      setTranscript(result.text)
      onTranscribedRef.current?.(result.text, result.consultationId)
      return
    }

    setTranscriptionStatus('failed')
    const message = result.status === 'failed' ? result.errorMessage : 'Transcription failed'
    onErrorRef.current?.(message)
  }, [])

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
      clockRef.current = setInterval(() => {
        elapsedRef.current += 1
        setElapsed(elapsedRef.current)
      }, 1_000)
    } catch {}
  }, [isRecording, isPaused])

  const reset = useCallback(() => {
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
    isRecording,
    isPaused,
    isTranscribing,
    transcriptionStatus,
    transcript,
    elapsed,
    formatElapsed,
  }
}
