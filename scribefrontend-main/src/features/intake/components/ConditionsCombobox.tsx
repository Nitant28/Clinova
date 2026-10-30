'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Loader2, Plus, X } from 'lucide-react'
import { searchCommonConditions } from '@/features/intake/conditions'
import { cn } from '@/lib/utils'

const MAX_OPTIONS = 12
const MAX_LENGTH = 120
const DEBOUNCE_MS = 200

type Option = { value: string; custom?: boolean }

/** Selections are joined with '; ' for chief_complaint, so a typed ';' must not split an entry. */
function clean(text: string) {
  return text.replace(/;/g, ',').replace(/\s+/g, ' ').trim().slice(0, MAX_LENGTH)
}

/**
 * "I am suffering from" multi-select: local common conditions appear instantly, then the clinic's
 * full catalogue (from `endpoint`) once the debounced request returns. Unmatched text can be
 * added as-is. ARIA combobox + listbox; arrows move, Enter picks, Escape closes, Backspace removes.
 */
export default function ConditionsCombobox({
  endpoint,
  inputId,
  describedBy,
  value,
  onChange,
  onPendingChange,
}: {
  /** Suggestions URL; `q` is appended. Public check-in: /api/patient/conditions?token=…; doctors: /api/reference/conditions. */
  endpoint: string
  inputId: string
  describedBy?: string
  value: string[]
  onChange: (next: string[]) => void
  /** Text typed but not yet picked, so the form can include it on submit. */
  onPendingChange?: (text: string) => void
}) {
  const listboxId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [remote, setRemote] = useState<{ q: string; list: string[] } | null>(null)
  const [loading, setLoading] = useState(false)
  const q = clean(query)

  useEffect(() => {
    if (q.length < 2) {
      setLoading(false)
      return
    }
    const controller = new AbortController()
    setLoading(true)
    const timer = window.setTimeout(() => {
      fetch(`${endpoint}${endpoint.includes('?') ? '&' : '?'}q=${encodeURIComponent(q)}`, { signal: controller.signal })
        .then((res) => (res.ok ? res.json() : { suggestions: [] }))
        .then((json: { suggestions?: unknown }) => {
          const list = Array.isArray(json.suggestions) ? json.suggestions.filter((s): s is string => typeof s === 'string') : []
          setRemote({ q, list })
        })
        .catch(() => {}) // Aborted or offline: the local suggestions are still shown.
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false)
        })
    }, DEBOUNCE_MS)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [q, endpoint])

  // Close when the patient taps or clicks anywhere outside the field.
  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  const options = useMemo<Option[]>(() => {
    if (!q) return []
    const taken = new Set(value.map((v) => v.toLowerCase()))
    const seen = new Set<string>()
    const out: Option[] = []
    for (const label of [...searchCommonConditions(q, MAX_OPTIONS), ...(remote?.q === q ? remote.list : [])]) {
      const key = label.toLowerCase()
      if (taken.has(key) || seen.has(key)) continue
      seen.add(key)
      out.push({ value: label })
      if (out.length >= MAX_OPTIONS) break
    }
    const typed = q.toLowerCase()
    if (q.length >= 2 && !seen.has(typed) && !taken.has(typed)) out.push({ value: q, custom: true })
    return out
  }, [q, remote, value])

  const showList = open && options.length > 0
  const activeIndex = Math.min(active, options.length - 1)

  function setText(text: string) {
    setQuery(text)
    setActive(0)
    onPendingChange?.(clean(text))
  }

  function add(label: string) {
    const entry = clean(label)
    if (entry && !value.some((v) => v.toLowerCase() === entry.toLowerCase())) onChange([...value, entry])
    setText('')
    setOpen(false)
    inputRef.current?.focus()
  }

  function remove(label: string) {
    onChange(value.filter((v) => v !== label))
    inputRef.current?.focus()
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        if (!options.length) return
        e.preventDefault()
        const step = e.key === 'ArrowDown' ? 1 : -1
        if (!showList) {
          setOpen(true)
          setActive(step === 1 ? 0 : options.length - 1)
        } else {
          setActive((activeIndex + step + options.length) % options.length)
        }
        return
      }
      case 'Enter':
        // Never submit the form from here: submitting is the patient's consent action.
        e.preventDefault()
        if (showList) add(options[activeIndex].value)
        else if (q.length >= 2) add(q)
        return
      case 'Escape':
        if (showList) {
          e.preventDefault()
          setOpen(false)
        } else if (query) {
          e.preventDefault()
          setText('')
        }
        return
      case 'Backspace':
        if (!query && value.length) remove(value[value.length - 1])
        return
      case 'Tab':
        setOpen(false)
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <div
        className="flex min-h-[46px] w-full cursor-text flex-wrap items-center gap-1.5 rounded-xl border border-line-strong bg-white px-2.5 py-2 shadow-[0_1px_2px_rgba(12,22,49,0.04)] transition hover:border-brand-200 focus-within:border-brand-500 focus-within:ring-4 focus-within:ring-brand-500/15"
        onClick={() => inputRef.current?.focus()}
      >
        {value.map((label) => (
          <span
            key={label}
            className="inline-flex min-w-0 max-w-full items-center gap-0.5 rounded-full bg-brand-50 py-0.5 pl-3 pr-0.5 text-xs font-medium text-brand-700 ring-1 ring-inset ring-brand-200"
          >
            <span className="min-w-0 break-words">{label}</span>
            <button
              type="button"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-brand-600 transition hover:bg-brand-100 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              onClick={() => remove(label)}
              aria-label={`Remove ${label}`}
            >
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={showList ? `${listboxId}-${activeIndex}` : undefined}
          aria-describedby={describedBy}
          aria-required="true"
          autoComplete="off"
          autoCapitalize="sentences"
          spellCheck={false}
          enterKeyHint="done"
          maxLength={MAX_LENGTH}
          className="min-w-[10rem] flex-1 bg-transparent px-1 py-1 text-sm text-ink placeholder:text-subtle focus:outline-none"
          placeholder={value.length ? 'Add another…' : 'Start typing, e.g. cough'}
          value={query}
          onChange={(e) => {
            setText(e.target.value)
            setOpen(true)
          }}
          onFocus={() => {
            if (query.trim()) setOpen(true)
          }}
          onBlur={(e) => {
            if (e.relatedTarget && !rootRef.current?.contains(e.relatedTarget as Node)) setOpen(false)
          }}
          onKeyDown={onKeyDown}
        />
        {loading && <Loader2 className="mr-1 h-4 w-4 shrink-0 animate-spin text-subtle" aria-hidden />}
      </div>

      <ul
        id={listboxId}
        role="listbox"
        aria-label="Suggestions"
        hidden={!showList}
        // Keep focus (and the phone keyboard) in the input while an option is tapped.
        onMouseDown={(e) => e.preventDefault()}
        className="absolute inset-x-0 top-full z-30 mt-1.5 max-h-60 overflow-y-auto overscroll-contain rounded-xl border border-line bg-white p-1 shadow-pop"
      >
        {options.map((option, i) => (
          <li
            key={`${option.custom ? 'add' : 'pick'}:${option.value}`}
            id={`${listboxId}-${i}`}
            role="option"
            aria-selected={i === activeIndex}
            onClick={() => add(option.value)}
            onMouseMove={() => {
              if (i !== activeIndex) setActive(i)
            }}
            className={cn(
              'flex cursor-pointer items-start gap-2 rounded-lg px-3 py-2.5 text-sm',
              i === activeIndex ? 'bg-brand-50 text-brand-800' : 'text-ink-soft',
            )}
          >
            {option.custom && <Plus className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden />}
            <span className="min-w-0 break-words">{option.custom ? `Add “${option.value}”` : option.value}</span>
          </li>
        ))}
      </ul>
      <p className="sr-only" aria-live="polite">
        {showList ? `${options.length} suggestion${options.length === 1 ? '' : 's'} available` : ''}
      </p>
    </div>
  )
}
