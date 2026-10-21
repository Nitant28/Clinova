'use client'

import { useState, useRef, useEffect, useCallback, useId } from 'react'
import { cn } from '@/lib/utils'
import { ui } from '@/components/ui/clinical-theme'

/** Catalogue entry from /api/medications/search. The catalogue has no dosing data. */
export interface MedicationResult {
  id: string
  brand_name: string
  generic_name: string | null
  composition: string | null
  manufacturer?: string | null
  pack?: string | null
}

interface Props {
  onSelect: (medication: MedicationResult) => void
  placeholder?: string
  disabled?: boolean
  id?: string
}

export default function MedicationAutocomplete({
  onSelect,
  placeholder = 'Search brand or ingredient (e.g. Augmentin, cetirizine)…',
  disabled,
  id,
}: Props) {
  const autoId = useId()
  const inputId = id ?? `med-${autoId}`
  const listId = `${inputId}-list`
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<MedicationResult[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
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
    const controller = new AbortController()
    abortRef.current = controller
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/medications/search?q=${encodeURIComponent(q)}`, { signal: controller.signal })
      const data = await res.json().catch(() => null)
      if (!res.ok || !Array.isArray(data)) throw new Error((data && data.error) || 'Medication catalogue is unavailable')
      setResults(data)
      setOpen(true)
      setActiveIndex(-1)
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') return
      setResults([])
      setError(err instanceof Error ? err.message : 'Medication catalogue is unavailable')
      setOpen(true)
    } finally {
      if (abortRef.current === controller) setLoading(false)
    }
  }, [])

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value
    setQuery(val)
    if (timerRef.current) clearTimeout(timerRef.current)
    if (val.trim().length < 2) {
      abortRef.current?.abort()
      setResults([])
      setOpen(false)
      setLoading(false)
      return
    }
    timerRef.current = setTimeout(() => search(val.trim()), 220)
  }

  function handleSelect(med: MedicationResult) {
    onSelect(med)
    setQuery('')
    setResults([])
    setOpen(false)
    setActiveIndex(-1)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      setOpen(false)
      setActiveIndex(-1)
      return
    }
    if (!open || results.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((i) => Math.min(i + 1, results.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (activeIndex >= 0 && activeIndex < results.length) handleSelect(results[activeIndex])
    }
  }

  return (
    <div ref={wrapperRef} className="relative">
      <div className="relative flex items-center">
        <input
          id={inputId}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeIndex >= 0 && results[activeIndex] ? `${listId}-${activeIndex}` : undefined}
          type="text"
          value={query}
          disabled={disabled}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            if (results.length > 0) setOpen(true)
          }}
          placeholder={placeholder}
          autoComplete="off"
          className={cn(ui.input, 'pr-10')}
        />
        {loading && (
          <div className="absolute right-3 h-4 w-4 animate-spin rounded-full border-2 border-line-strong border-t-brand-600" aria-hidden />
        )}
      </div>

      {open && query.trim().length >= 2 && (
        <div className={ui.dropdown}>
          {error ? (
            <div className="p-3 text-center text-xs text-rose-700">{error}</div>
          ) : results.length === 0 && !loading ? (
            <div className="p-3 text-center text-xs text-muted">No medicines found in the catalogue</div>
          ) : (
            <ul id={listId} role="listbox" aria-label="Medication results">
              {results.map((med, i) => (
                <li
                  key={med.id}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === activeIndex}
                  onMouseDown={(e) => {
                    e.preventDefault()
                    handleSelect(med)
                  }}
                  onMouseEnter={() => setActiveIndex(i)}
                  className={cn(
                    'cursor-pointer border-l-2 px-4 py-2.5 transition-colors',
                    i === activeIndex ? 'border-brand-300 bg-brand-50' : 'border-transparent hover:bg-surface-raised',
                  )}
                >
                  <div className="text-xs font-semibold text-ink">{med.brand_name}</div>
                  {med.composition && <div className="mt-0.5 font-mono text-[10px] text-muted">{med.composition}</div>}
                  {(med.manufacturer || med.pack) && (
                    <div className="mt-0.5 text-[10px] text-subtle">{[med.manufacturer, med.pack].filter(Boolean).join(' · ')}</div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
