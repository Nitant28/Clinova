'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { cn } from '@/lib/utils'
import type { ICD10Entry } from '@/app/api/reference/icd10/search/route'

interface Props {
  value: string       // selected code
  name: string        // selected display name
  onChange: (code: string, name: string) => void
  required?: boolean
}

export default function DiagnosisSearch({ value, name, onChange, required }: Props) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [results, setResults] = useState<ICD10Entry[]>([])
  const [loading, setLoading] = useState(false)
  const [activeIdx, setActiveIdx] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const search = useCallback(async (q: string) => {
    if (!q.trim()) { setResults([]); return }
    setLoading(true)
    try {
      const res = await fetch(`/api/icd10/search?q=${encodeURIComponent(q)}`)
      if (res.ok) setResults(await res.json())
    } catch {}
    setLoading(false)
  }, [])

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => search(query), 200)
    return () => { if (timerRef.current) clearTimeout(timerRef.current) }
  }, [query, search])

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
        setQuery('')
      }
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

  function clear(e: React.MouseEvent) {
    e.stopPropagation()
    onChange('', '')
    setQuery('')
    setResults([])
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (!open || results.length === 0) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIdx((i) => Math.min(i + 1, results.length - 1)) }
    if (e.key === 'ArrowUp')   { e.preventDefault(); setActiveIdx((i) => Math.max(i - 1, 0)) }
    if (e.key === 'Enter')     { e.preventDefault(); if (results[activeIdx]) select(results[activeIdx]) }
    if (e.key === 'Escape')    { setOpen(false); setQuery('') }
  }

  return (
    <div ref={containerRef} className="relative">
      {/* Trigger — shows selected value or search input */}
      <div
        className={cn(
          'input flex cursor-pointer items-center gap-2 pr-8',
          open && 'ring-2 ring-blue-500 ring-offset-0',
        )}
        onClick={() => { setOpen(true); setTimeout(() => inputRef.current?.focus(), 0) }}
      >
        {open ? (
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setActiveIdx(0) }}
            onKeyDown={handleKeyDown}
            placeholder="Search by code or condition…"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-gray-400"
            autoComplete="off"
          />
        ) : (
          <span className={cn('flex-1 truncate text-sm', !value && 'text-gray-400')}>
            {value ? `${value.slice(0, 3)}.${value.slice(3)} — ${name}` : 'Select diagnosis…'}
          </span>
        )}

        {/* Clear button */}
        {value && !open && (
          <button
            type="button"
            onClick={clear}
            className="absolute right-7 text-gray-400 hover:text-gray-600"
            tabIndex={-1}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        )}

        {/* Chevron */}
        <svg
          width="14" height="14" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="2.5"
          className={cn('absolute right-2.5 shrink-0 text-gray-400 transition-transform', open && 'rotate-180')}
        >
          <polyline points="6 9 12 15 18 9"/>
        </svg>
      </div>

      {/* Hidden native select for form validation */}
      {required && (
        <select
          value={value}
          onChange={() => {}}
          required
          className="absolute inset-0 opacity-0 pointer-events-none"
          tabIndex={-1}
          aria-hidden
        >
          <option value="" />
          {value && <option value={value}>{name}</option>}
        </select>
      )}

      {/* Dropdown */}
      {open && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-72 overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg">
          {loading && (
            <div className="px-3 py-2 text-xs text-gray-400">Searching…</div>
          )}
          {!loading && query.length === 0 && (
            <div className="px-3 py-2 text-xs text-gray-400">Type a code (e.g. H66) or condition name</div>
          )}
          {results.map((entry, i) => {
            const dotCode = `${entry.code.slice(0, 3)}.${entry.code.slice(3)}`
            return (
              <button
                key={entry.code}
                type="button"
                onMouseDown={(e) => { e.preventDefault(); select(entry) }}
                onMouseEnter={() => setActiveIdx(i)}
                className={cn(
                  'flex w-full items-baseline gap-2.5 px-3 py-2 text-left text-sm',
                  i === activeIdx ? 'bg-blue-50 text-blue-900' : 'text-gray-800 hover:bg-gray-50',
                )}
              >
                <span className={cn('shrink-0 font-mono text-xs font-semibold', i === activeIdx ? 'text-blue-600' : 'text-gray-400')}>
                  {dotCode}
                </span>
                <span className="truncate">{entry.name}</span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
