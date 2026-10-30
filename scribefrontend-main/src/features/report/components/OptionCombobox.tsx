'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ui } from '@/components/ui/clinical-theme'

/** Prefix matches first, then word-start matches, then anywhere. */
export function rankOptions(options: string[], query: string, exclude: string[] = [], limit = 12): string[] {
  const q = query.trim().toLowerCase()
  const taken = new Set(exclude.map((e) => e.toLowerCase()))
  const pool = options.filter((o) => !taken.has(o.toLowerCase()))
  if (!q) return pool.slice(0, limit)
  const scored: Array<[number, string]> = []
  for (const o of pool) {
    const l = o.toLowerCase()
    const score = l.startsWith(q) ? 0 : l.split(/[\s/(:,-]+/).some((w) => w.startsWith(q)) ? 1 : l.includes(q) ? 2 : -1
    if (score >= 0) scored.push([score, o])
  }
  return scored.sort((a, b) => a[0] - b[0]).slice(0, limit).map(([, o]) => o)
}

export type RemoteSource = 'conditions' | 'medicines'

/** Catalogue lookups behind a dropdown, so it can offer every disease or every medicine, not just a short list. */
const REMOTE: Record<RemoteSource, (q: string, signal: AbortSignal) => Promise<string[]>> = {
  conditions: async (q, signal) => {
    const res = await fetch(`/api/reference/conditions?q=${encodeURIComponent(q)}`, { signal })
    const json = await res.json().catch(() => null)
    return res.ok && Array.isArray(json?.suggestions) ? json.suggestions.filter((s: unknown): s is string => typeof s === 'string') : []
  },
  medicines: async (q, signal) => {
    const res = await fetch(`/api/medications/search?q=${encodeURIComponent(q)}`, { signal })
    const json = await res.json().catch(() => null)
    return res.ok && Array.isArray(json)
      ? json.map((m: { brand_name?: unknown }) => (typeof m?.brand_name === 'string' ? m.brand_name : '')).filter(Boolean)
      : []
  },
}

/**
 * Type-to-filter dropdown. Picking an option or pressing Enter adds it. With a `source`, the catalogue
 * is searched as the doctor types. Free text is allowed so the doctor is never blocked by a missing option.
 */
export default function OptionCombobox({
  options,
  exclude = [],
  onPick,
  placeholder,
  label,
  disabled,
  allowFreeText = true,
  source,
}: {
  options: string[]
  exclude?: string[]
  onPick: (value: string) => void
  placeholder: string
  label: string
  disabled?: boolean
  allowFreeText?: boolean
  /** Also search this catalogue as the doctor types (debounced). */
  source?: RemoteSource
}) {
  const id = useId()
  const listId = `${id}-list`
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [remote, setRemote] = useState<{ q: string; list: string[] } | null>(null)
  const [loading, setLoading] = useState(false)
  const term = query.trim()

  useEffect(() => {
    if (!source || term.length < 2) {
      setLoading(false)
      return
    }
    const controller = new AbortController()
    setLoading(true)
    const timer = setTimeout(() => {
      REMOTE[source](term, controller.signal)
        .then((list) => setRemote({ q: term, list }))
        .catch(() => {}) // Aborted or offline: the local options are still shown.
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false)
        })
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [source, term])

  const matches = useMemo(() => {
    const local = rankOptions(options, query, exclude)
    if (!source || remote?.q !== term) return local
    const taken = new Set([...local, ...exclude].map((o) => o.toLowerCase()))
    return [...local, ...remote.list.filter((o) => !taken.has(o.toLowerCase()))].slice(0, 12)
  }, [options, query, exclude, source, remote, term])
  const free = query.trim()
  const showFree = allowFreeText && free.length > 1 && !matches.some((m) => m.toLowerCase() === free.toLowerCase())
  const rows = showFree ? [...matches, free] : matches

  function pick(value: string) {
    const v = value.trim()
    if (!v) return
    onPick(v)
    setQuery('')
    setActive(0)
    // Close after a pick; typing again reopens the list.
    setOpen(false)
  }

  return (
    <div className="relative">
      <input
        id={id}
        role="combobox"
        aria-label={label}
        aria-expanded={open && rows.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && rows[active] ? `${id}-opt-${active}` : undefined}
        autoComplete="off"
        className={cn(ui.input, 'h-10 text-sm')}
        placeholder={placeholder}
        value={query}
        disabled={disabled}
        onChange={(e) => {
          setQuery(e.target.value)
          setActive(0)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => {
          blurTimer.current = setTimeout(() => setOpen(false), 120)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setOpen(true)
            setActive((i) => Math.min(i + 1, rows.length - 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((i) => Math.max(i - 1, 0))
          } else if (e.key === 'Enter') {
            e.preventDefault()
            if (open && rows[active]) pick(rows[active])
            else if (allowFreeText) pick(free)
          } else if (e.key === 'Escape') {
            setOpen(false)
          }
        }}
      />
      {loading && <span className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" aria-hidden />}
      {open && rows.length > 0 && !disabled && (
        <ul id={listId} role="listbox" aria-label={label} className={ui.dropdown}>
          {rows.map((row, i) => {
            const isFree = showFree && i === rows.length - 1
            return (
              <li
                key={`${row}-${i}`}
                id={`${id}-opt-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault()
                  if (blurTimer.current) clearTimeout(blurTimer.current)
                  pick(row)
                }}
                onMouseEnter={() => setActive(i)}
                className={cn(
                  'flex cursor-pointer items-center gap-2 px-3 py-2 text-sm',
                  i === active ? 'bg-brand-50 text-brand-800' : 'text-ink-soft',
                )}
              >
                {isFree ? (
                  <>
                    <Plus className="h-3.5 w-3.5 shrink-0 text-brand-600" aria-hidden />
                    Add &ldquo;{row}&rdquo;
                  </>
                ) : (
                  row
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
