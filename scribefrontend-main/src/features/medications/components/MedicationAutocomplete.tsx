'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import { cn } from '@/lib/utils'

export interface MedicationResult {
  id: string
  brand_name: string
  generic_name: string | null
  composition: string | null
  default_dosage: string | null
  default_frequency: string | null
  default_duration: string | null
}

interface Props {
  onSelect: (medication: MedicationResult) => void
  placeholder?: string
  initialValue?: string
}

export default function MedicationAutocomplete({
  onSelect,
  placeholder = 'Search medications (e.g. Augmentin, Azithral)…',
  initialValue = '',
}: Props) {
  const [query, setQuery] = useState(initialValue)
  const [results, setResults] = useState<MedicationResult[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)

  const wrapperRef = useRef<HTMLDivElement>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    function handleMouseDown(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false)
        setActiveIndex(-1)
      }
    }
    document.addEventListener('mousedown', handleMouseDown)
    return () => document.removeEventListener('mousedown', handleMouseDown)
  }, [])

  const search = useCallback(async (q: string) => {
    abortRef.current?.abort()
    abortRef.current = new AbortController()

    setLoading(true)
    try {
      const res = await fetch(
        `/api/medications/search?q=${encodeURIComponent(q)}`,
        { signal: abortRef.current.signal },
      )
      const data: MedicationResult[] = await res.json()
      setResults(data)
      setOpen(true)
      setActiveIndex(-1)
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') return
    } finally {
      setLoading(false)
    }
  }, [])

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value
    setQuery(val)

    if (timerRef.current) clearTimeout(timerRef.current)

    if (val.trim().length < 2) {
      setResults([])
      setOpen(false)
      setLoading(false)
      return
    }

    timerRef.current = setTimeout(() => search(val.trim()), 200)
  }

  function handleSelect(med: MedicationResult) {
    onSelect(med)
    setQuery(med.brand_name)
    setResults([])
    setOpen(false)
    setActiveIndex(-1)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open || results.length === 0) return

    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((i) => Math.min(i + 1, results.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (activeIndex >= 0 && activeIndex < results.length) {
        handleSelect(results[activeIndex])
      }
    } else if (e.key === 'Escape') {
      setOpen(false)
      setActiveIndex(-1)
    }
  }

  const showDropdown = open && query.trim().length >= 2

  return (
    <div ref={wrapperRef} className="relative">
      <div className="relative flex items-center">
        <input
          type="text"
          value={query}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onFocus={() => { if (results.length > 0) setOpen(true) }}
          placeholder={placeholder}
          autoComplete="off"
          className="input pr-10"
        />
        {loading && (
          <div className="absolute right-3 h-4 w-4 animate-spin rounded-full border-2 border-line border-t-brand-700" />
        )}
      </div>

      {showDropdown && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-line bg-white shadow-soft">
          {results.length === 0 && !loading ? (
            <div className="p-3 text-center text-xs text-muted">
              No medications found
            </div>
          ) : (
            results.map((med, i) => (
              <div
                key={med.id}
                onMouseDown={() => handleSelect(med)}
                onMouseEnter={() => setActiveIndex(i)}
                className={cn(
                  'cursor-pointer px-4 py-2.5 transition-colors border-l-2',
                  i === activeIndex
                    ? 'bg-brand-50 border-brand-700 text-brand-900'
                    : 'border-transparent hover:bg-canvas text-ink',
                )}
              >
                <div className="text-xs font-semibold text-ink">
                  {med.brand_name}
                </div>
                {med.generic_name && (
                  <div className="text-[11px] text-muted mt-0.5">
                    {med.generic_name}
                  </div>
                )}
                {med.composition && (
                  <div className="text-[10px] text-muted/70 mt-0.5 font-mono">
                    {med.composition}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}
