'use client'

import { useState, useEffect, useRef } from 'react'
import type { DrugInteractionResult } from '@/app/api/safety/drug-interactions/route'

export type { DrugInteractionResult }

interface Options {
  currentMedications: string
  prescribedMedication: string
  age?: number
  debounceMs?: number
}

export function useDrugInteractions({
  currentMedications,
  prescribedMedication,
  age,
  debounceMs = 300,
}: Options) {
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<DrugInteractionResult | null>(null)
  const [error, setError] = useState('')
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    const trimmedCurrent = currentMedications.trim()
    const trimmedPrescribed = prescribedMedication.trim()

    // Clear result when inputs are insufficient
    if (!trimmedCurrent || trimmedPrescribed.length < 2) {
      setResult(null)
      setError('')
      setLoading(false)
      return
    }

    const timer = setTimeout(async () => {
      // Abort any in-flight request
      abortRef.current?.abort()
      abortRef.current = new AbortController()

      setLoading(true)
      setError('')

      try {
        const res = await fetch('/api/safety/drug-interactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            currentMedications: trimmedCurrent,
            prescribedMedication: trimmedPrescribed,
            age,
          }),
          signal: abortRef.current.signal,
        })

        const json = await res.json()

        if (!res.ok) {
          setError(json.error ?? 'Could not check interactions — please verify manually')
          setResult(null)
        } else {
          setResult(json as DrugInteractionResult)
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') return
        setError('Could not check interactions — please verify manually')
        setResult(null)
      } finally {
        setLoading(false)
      }
    }, debounceMs)

    return () => {
      clearTimeout(timer)
      abortRef.current?.abort()
    }
  }, [currentMedications, prescribedMedication, age, debounceMs])

  return { loading, result, error }
}
