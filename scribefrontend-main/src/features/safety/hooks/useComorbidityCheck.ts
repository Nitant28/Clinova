'use client'

import { useState, useEffect, useRef } from 'react'
import type { ComorbidityResult } from '@/app/api/safety/comorbidity-check/route'

export type { ComorbidityResult }
export type { ComorbidityFlag } from '@/app/api/safety/comorbidity-check/route'

interface Options {
  comorbidities: string[]
  newPrescription: string
  debounceMs?: number
}

export function useComorbidityCheck({
  comorbidities,
  newPrescription,
  debounceMs = 300,
}: Options) {
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<ComorbidityResult | null>(null)
  const [error, setError] = useState('')
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    const trimmedPrescription = newPrescription.trim()

    if (comorbidities.length === 0 || trimmedPrescription.length < 2) {
      setResult(null)
      setError('')
      setLoading(false)
      return
    }

    const timer = setTimeout(async () => {
      abortRef.current?.abort()
      abortRef.current = new AbortController()

      setLoading(true)
      setError('')

      try {
        const res = await fetch('/api/safety/comorbidity-check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            comorbidities,
            new_prescription: trimmedPrescription,
          }),
          signal: abortRef.current.signal,
        })

        const json = await res.json()

        if (!res.ok) {
          setError(json.error ?? 'Could not check comorbidities — please verify manually')
          setResult(null)
        } else {
          setResult(json as ComorbidityResult)
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') return
        setError('Could not check comorbidities — please verify manually')
        setResult(null)
      } finally {
        setLoading(false)
      }
    }, debounceMs)

    return () => {
      clearTimeout(timer)
      abortRef.current?.abort()
    }
  }, [comorbidities, newPrescription, debounceMs])

  return { loading, result, error }
}
