'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import type { DebugLog, LogType } from '@/lib/logging/debug-logger'

const TYPE_STYLES: Record<LogType, { bg: string; text: string; dot: string; label: string }> = {
  'api-in':      { bg: 'bg-blue-500/15',   text: 'text-blue-300',   dot: 'bg-blue-400',   label: 'IN'  },
  'llm-request': { bg: 'bg-violet-500/15', text: 'text-violet-300', dot: 'bg-violet-400', label: 'LLM' },
  'llm-response':{ bg: 'bg-emerald-500/15',text: 'text-emerald-300',dot: 'bg-emerald-400',label: 'RES' },
  'fda-fetch':   { bg: 'bg-amber-500/15',  text: 'text-amber-300',  dot: 'bg-amber-400',  label: 'FDA' },
  'db-query':    { bg: 'bg-cyan-500/15',   text: 'text-cyan-300',   dot: 'bg-cyan-400',   label: 'DB'  },
  'error':       { bg: 'bg-red-500/15',    text: 'text-red-300',    dot: 'bg-red-400',    label: 'ERR' },
}

function fmt(ts: number) {
  const d = new Date(ts)
  return d.toLocaleTimeString('en-GB', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }) +
    '.' + String(d.getMilliseconds()).padStart(3, '0')
}

function JsonView({ data }: { data: unknown }) {
  const text = JSON.stringify(data, null, 2)
  return (
    <pre className="mt-1.5 max-h-64 overflow-auto rounded bg-black/40 p-2 text-[10px] leading-relaxed text-gray-300 whitespace-pre-wrap break-all">
      {text}
    </pre>
  )
}

function LogRow({ entry }: { entry: DebugLog }) {
  const [open, setOpen] = useState(false)
  const style = TYPE_STYLES[entry.type] ?? TYPE_STYLES['api-in']

  return (
    <div className={`rounded-md px-2.5 py-2 text-[11px] font-mono ${style.bg}`}>
      <button
        type="button"
        className="flex w-full items-start gap-2 text-left"
        onClick={() => setOpen(o => !o)}
      >
        <span className={`mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full ${style.dot}`} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className={`rounded px-1 py-px text-[9px] font-bold uppercase tracking-widest ring-1 ring-inset ring-white/10 ${style.text}`}>
              {style.label}
            </span>
            <span className="truncate text-gray-200">{entry.label}</span>
            {entry.durationMs !== undefined && (
              <span className="ml-auto shrink-0 text-gray-500">{entry.durationMs}ms</span>
            )}
          </div>
          <div className="mt-0.5 text-[10px] text-gray-500">{fmt(entry.ts)}</div>
        </div>
        <svg
          width="10" height="10" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="2.5"
          className={`mt-1 shrink-0 text-gray-600 transition-transform ${open ? 'rotate-180' : ''}`}
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {open && entry.data !== undefined && <JsonView data={entry.data} />}
    </div>
  )
}

export default function LogsPanel() {
  const [open, setOpen] = useState(false)
  const [logs, setLogs] = useState<DebugLog[]>([])
  const [autoRefresh, setAutoRefresh] = useState(true)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const fetchLogs = useCallback(async () => {
    try {
      const res = await fetch('/api/debug/logs')
      if (res.ok) setLogs(await res.json())
    } catch {}
  }, [])

  const clearLogs = useCallback(async () => {
    await fetch('/api/debug/logs', { method: 'DELETE' })
    setLogs([])
  }, [])

  useEffect(() => {
    if (!open) return
    fetchLogs()
    if (autoRefresh) {
      intervalRef.current = setInterval(fetchLogs, 1000)
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current)
    }
  }, [open, autoRefresh, fetchLogs])

  return (
    <div className="fixed top-3 right-3 z-50 flex flex-col items-end gap-2">
      {/* Toggle button */}
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        title="API Logs"
        className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-900 text-gray-400 shadow-lg ring-1 ring-white/10 hover:text-white transition-colors"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <polyline points="4 17 10 11 4 5" />
          <line x1="12" y1="19" x2="20" y2="19" />
        </svg>
        {logs.length > 0 && !open && (
          <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-violet-500 text-[9px] font-bold text-white">
            {logs.length > 99 ? '99' : logs.length}
          </span>
        )}
      </button>

      {/* Panel */}
      {open && (
        <div className="w-[420px] rounded-xl bg-gray-950 shadow-2xl ring-1 ring-white/10 flex flex-col max-h-[80vh]">
          {/* Header */}
          <div className="flex items-center gap-2 border-b border-white/5 px-3 py-2">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-violet-400">
              <polyline points="4 17 10 11 4 5" />
              <line x1="12" y1="19" x2="20" y2="19" />
            </svg>
            <span className="text-xs font-semibold text-gray-300 flex-1">API Logs</span>
            <span className="text-[10px] text-gray-600">{logs.length} entries</span>
            <button
              type="button"
              onClick={() => setAutoRefresh(a => !a)}
              title={autoRefresh ? 'Pause auto-refresh' : 'Resume auto-refresh'}
              className={`rounded px-1.5 py-0.5 text-[10px] font-medium ring-1 ring-inset transition-colors ${
                autoRefresh
                  ? 'bg-emerald-500/15 text-emerald-400 ring-emerald-500/30'
                  : 'bg-white/5 text-gray-500 ring-white/10'
              }`}
            >
              {autoRefresh ? 'live' : 'paused'}
            </button>
            <button
              type="button"
              onClick={fetchLogs}
              title="Refresh"
              className="rounded p-1 text-gray-500 hover:text-gray-300 transition-colors"
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/>
                <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/>
              </svg>
            </button>
            <button
              type="button"
              onClick={clearLogs}
              title="Clear logs"
              className="rounded p-1 text-gray-500 hover:text-red-400 transition-colors"
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/>
                <path d="M9 6V4h6v2"/>
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded p-1 text-gray-500 hover:text-gray-300 transition-colors"
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
            </button>
          </div>

          {/* Log list */}
          <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
            {logs.length === 0 ? (
              <p className="py-8 text-center text-[11px] text-gray-600">No logs yet — make an API call</p>
            ) : (
              logs.map(entry => <LogRow key={entry.id} entry={entry} />)
            )}
          </div>
        </div>
      )}
    </div>
  )
}
