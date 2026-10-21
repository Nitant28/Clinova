'use client'

import { useState, useEffect, useRef, useCallback, useId } from 'react'
import { cn } from '@/lib/utils'
import { ui } from '@/components/ui/clinical-theme'

export interface ICD10Entry {
  code: string
  name: string
}

interface Props {
  value: string // selected code
  name: string // selected display name
  onChange: (code: string, name: string) => void
  region?: 'ear' | 'nose' | 'throat' | null
  disabled?: boolean
  id?: string
}

export function formatIcdCode(code: string) {
  return code.length > 3 ? `${code.slice(0, 3)}.${code.slice(3)}` : code
}

/** Searchable ICD-10-CM 2022 picker (server catalogue at /api/reference/icd10/search). */
export default function DiagnosisSearch({ value, name, onChange, region, disabled, id }: Props) {
  const autoId = useId()
  const inputId = id ?? `dx-${autoId}`
  const listId = `${inputId}-list`
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [results, setResults] = useState<ICD10Entry[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activeIdx, setActiveIdx] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  const search = useCallback(
    async (q: string) => {
      abortRef.current?.abort()
      if (q.trim().length < 2) {
        setResults([])
        setLoading(false)
        return
      }
      const controller = new AbortController()
      abortRef.current = controller
      setLoading(true)
      setError(null)
      try {
        const params = new URLSearchParams({ q })
        if (region) params.set('region', region)
        const res = await fetch(`/api/icd10/search?${params}`, { signal: controller.signal })
        const json = await res.json().catch(() => null)
        if (!res.ok || !Array.isArray(json)) throw new Error((json && json.error) || 'Diagnosis search is unavailable')
        setResults(json)
        setActiveIdx(0)
      } catch (err) {
        if ((err as Error).name === 'AbortError') return
        setResults([])
        setError(err instanceof Error ? err.message : 'Diagnosis search is unavailable')
      } finally {
        if (abortRef.current === controller) setLoading(false)
      }
    },
    [region],
  )

  useEffect(() => {
    const timer = setTimeout(() => search(query), 200)
    return () => clearTimeout(timer)
  }, [query, search])

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [])

  function select(entry: ICD10Entry) {
    onChange(entry.code, entry.name)
    setOpen(false)
    setQuery('')
    setResults([])
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      setOpen(false)
      return
    }
    if (!results.length) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setActiveIdx((i) => Math.min(i + 1, results.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIdx((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (results[activeIdx]) select(results[activeIdx])
    }
  }

  return (
    <div ref={containerRef} className="relative space-y-2">
      {value && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-brand-200 bg-brand-50 px-3 py-2.5">
          <div className="min-w-0">
            <span className="font-mono text-xs font-bold text-brand-700">{formatIcdCode(value)}</span>
            <span className="ml-2 text-sm font-medium text-ink">{name}</span>
          </div>
          {!disabled && (
            <button type="button" className={ui.btnGhost} onClick={() => onChange('', '')} aria-label="Clear selected diagnosis">
              Clear
            </button>
          )}
        </div>
      )}
      <input
        id={inputId}
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && results[activeIdx] ? `${listId}-${results[activeIdx].code}` : undefined}
        className={ui.input}
        value={query}
        disabled={disabled}
        placeholder={value ? 'Search to change diagnosis (code or condition)…' : 'Search ICD-10 by code (e.g. H66) or condition…'}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
        }}
        onKeyDown={handleKeyDown}
      />
      {open && query.trim().length >= 2 && (
        <div className={ui.dropdown}>
          {loading && <div className="px-3 py-2 text-xs text-muted">Searching ICD-10-CM…</div>}
          {!loading && error && <div className="px-3 py-2 text-xs text-rose-700">{error}</div>}
          {!loading && !error && results.length === 0 && (
            <div className="px-3 py-2 text-xs text-muted">No ICD-10-CM match. Try another term or the code.</div>
          )}
          <ul id={listId} role="listbox" aria-label="ICD-10 results">
            {results.map((entry, i) => (
              <li
                key={entry.code}
                id={`${listId}-${entry.code}`}
                role="option"
                aria-selected={i === activeIdx}
                onMouseDown={(e) => {
                  e.preventDefault()
                  select(entry)
                }}
                onMouseEnter={() => setActiveIdx(i)}
                className={cn(
                  'flex cursor-pointer items-baseline gap-2.5 px-3 py-2 text-sm',
                  i === activeIdx ? 'bg-brand-50 text-ink' : 'text-ink-soft hover:bg-surface-raised',
                )}
              >
                <span className="shrink-0 font-mono text-xs font-semibold text-brand-700">{formatIcdCode(entry.code)}</span>
                <span className="truncate">{entry.name}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
